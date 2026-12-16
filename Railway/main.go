// Harbor's optional private backup. The only HTTP listener belongs to tsnet.
// Do not replace it with a host network listener, public domain or Funnel.
package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/coder/websocket"
	"tailscale.com/tsnet"
)

const port = "8787"

var tailRange = netip.MustParsePrefix("100.64.0.0/10")

type peer struct {
	ip netip.Addr
	id string
}

func parsePeer(value string) (peer, error) {
	raw, id, ok := strings.Cut(strings.TrimSpace(value), "/")
	ip, err := netip.ParseAddr(raw)
	if !ok || err != nil || !tailRange.Contains(ip) || len(id) < 2 || strings.ContainsAny(id, "/ ,\r\n\t") {
		return peer{}, errors.New("expected a Tailscale IPv4/stable-device-ID pair")
	}
	return peer{ip, id}, nil
}
func config(target, list string) (peer, map[netip.Addr]string, error) {
	mac, err := parsePeer(target)
	if err != nil {
		return peer{}, nil, fmt.Errorf("HARBOR_MAC: %w", err)
	}
	clients := map[netip.Addr]string{}
	for _, s := range strings.Split(list, ",") {
		p, err := parsePeer(s)
		if err != nil {
			return peer{}, nil, fmt.Errorf("HARBOR_CLIENTS: %w", err)
		}
		clients[p.ip] = p.id
	}
	return mac, clients, nil
}

type relay struct {
	hosts   map[string]bool
	clients map[netip.Addr]string
	matches func(context.Context, peer) bool
	desktop func(context.Context) (net.Conn, error)
	slots   chan struct{}
	assets  http.Handler
}

func (s *relay) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
	addr, err := netip.ParseAddrPort(r.RemoteAddr)
	expected := s.clients[addr.Addr()]
	if err != nil || expected == "" || !s.hosts[r.Host] || !s.matches(r.Context(), peer{addr.Addr(), expected}) {
		http.Error(w, "Private device access only", 403)
		return
	}
	if r.URL.RawQuery != "" || r.Method != "GET" && r.Method != "HEAD" {
		http.Error(w, "Unsupported request", 400)
		return
	}
	origin := r.Header.Values("Origin")
	if len(origin) > 1 || len(origin) == 1 && origin[0] != "http://"+r.Host {
		http.Error(w, "Invalid origin", 403)
		return
	}
	h.Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws://"+r.Host+"/screen; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
	switch r.URL.EscapedPath() {
	case "/", "/app.js", "/harbor.svg", "/style.css":
		s.assets.ServeHTTP(w, r)
	case "/screen":
		if len(origin) != 1 || r.Method != "GET" {
			http.Error(w, "Origin required", 403)
			return
		}
		s.screen(w, r)
	default:
		http.NotFound(w, r)
	}
}
func (s *relay) screen(w http.ResponseWriter, r *http.Request) {
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	default:
		http.Error(w, "Busy", 429)
		return
	}
	ws, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer ws.CloseNow()
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	dialCtx, stop := context.WithTimeout(ctx, 12*time.Second)
	mac, err := s.desktop(dialCtx)
	stop()
	if err != nil {
		ws.Close(websocket.StatusTryAgainLater, "Mac unavailable")
		return
	}
	defer mac.Close()
	browser := websocket.NetConn(ctx, ws, websocket.MessageBinary)
	ws.SetReadLimit(4 << 20)
	done := make(chan struct{}, 2)
	copyStream := func(to, from net.Conn) { _, _ = io.Copy(to, from); done <- struct{}{} }
	go copyStream(mac, browser)
	go copyStream(browser, mac)
	tick := time.NewTicker(30 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-done:
			return
		case <-ctx.Done():
			return
		case <-tick.C:
			pingCtx, finish := context.WithTimeout(ctx, 10*time.Second)
			err := ws.Ping(pingCtx)
			finish()
			if err != nil {
				return
			}
		}
	}
}

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
func run() error {
	mac, clients, err := config(os.Getenv("HARBOR_MAC"), os.Getenv("HARBOR_CLIENTS"))
	if err != nil {
		return err
	}
	if os.Getenv("RAILWAY_VOLUME_MOUNT_PATH") != "/data" {
		return errors.New("mount the private Railway volume at /data before starting")
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	// Persist the device identity across deployments, not credentials or sessions.
	ts := &tsnet.Server{Hostname: "harbor-backup", Dir: "/data/tailscale"}
	defer ts.Close()
	status, err := ts.Up(ctx)
	if err != nil {
		return err
	}
	var ip netip.Addr
	for _, a := range status.TailscaleIPs {
		if tailRange.Contains(a) {
			ip = a
			break
		}
	}
	if !ip.IsValid() {
		return errors.New("Tailscale IPv4 not ready")
	}
	lc, err := ts.LocalClient()
	if err != nil {
		return err
	}
	matches := func(c context.Context, p peer) bool {
		who, e := lc.WhoIs(c, net.JoinHostPort(p.ip.String(), "0"))
		if e != nil || who.Node == nil || string(who.Node.StableID) != p.id {
			return false
		}
		for _, a := range who.Node.Addresses {
			if a.IsSingleIP() && a.Addr() == p.ip {
				return true
			}
		}
		return false
	}
	desktop := func(c context.Context) (net.Conn, error) {
		if !matches(c, mac) {
			return nil, errors.New("target identity mismatch or Mac offline")
		}
		return ts.Dial(c, "tcp", net.JoinHostPort(mac.ip.String(), "5900"))
	}
	authority := net.JoinHostPort(ip.String(), port)
	hosts := map[string]bool{authority: true}
	if status.Self != nil {
		name := strings.TrimSuffix(status.Self.DNSName, ".")
		if name != "" {
			short, _, _ := strings.Cut(name, ".")
			hosts[net.JoinHostPort(short, port)] = true
			hosts[net.JoinHostPort(name, port)] = true
		}
	}
	ln, err := ts.Listen("tcp4", ":"+port)
	if err != nil {
		return err
	}
	handler := &relay{hosts: hosts, clients: clients, matches: matches, desktop: desktop, slots: make(chan struct{}, 3), assets: http.FileServer(http.Dir("Web"))}
	server := &http.Server{Handler: handler, ReadHeaderTimeout: 8 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	go func() { <-ctx.Done(); server.Close() }()
	log.Printf("Harbor is ready on Tailscale only at http://%s/", authority)
	// On startup verify only the greeting, once when the selected Mac is online.
	go func() {
		for ctx.Err() == nil {
			check, finish := context.WithTimeout(ctx, 10*time.Second)
			st, e := lc.Status(check)
			if e == nil {
				for _, p := range st.Peer {
					if string(p.ID) == mac.id && p.Online {
						conn, e := desktop(check)
						ok := false
						if e == nil {
							conn.SetReadDeadline(time.Now().Add(5 * time.Second))
							b := make([]byte, 12)
							_, e = io.ReadFull(conn, b)
							conn.Close()
							ok = e == nil && strings.HasPrefix(string(b), "RFB ")
						}
						log.Printf("Startup check: received Screen Sharing greeting = %t", ok)
						finish()
						return
					}
				}
			}
			finish()
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Minute):
			}
		}
	}()
	err = server.Serve(ln)
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}
