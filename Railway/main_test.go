package main

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func TestConfig(t *testing.T) {
	for _, bad := range []string{"", "100.64.0.5", "100.64.0.5/", "example.com/id", "192.168.1.100/id", "100.128.0.1/id", "100.64.0.1:80/id", "100.64.0.1/id/other"} {
		if _, err := parsePeer(bad); err == nil {
			t.Fatalf("accepted %q", bad)
		}
	}
	if _, _, e := config("100.64.0.1/mac", ""); e == nil {
		t.Fatal("empty client list allowed")
	}
	if _, c, e := config("100.64.0.1/mac", "100.64.0.2/phone, 100.64.0.3/laptop"); e != nil || len(c) != 2 {
		t.Fatal("valid list rejected")
	}
}

func TestAccess(t *testing.T) {
	ip := netip.MustParseAddr("100.64.0.2")
	host := "backup:8787"
	s := relay{hosts: map[string]bool{host: true}, clients: map[netip.Addr]string{ip: "phone"}, matches: func(_ context.Context, p peer) bool { return p.id == "phone" && p.ip == ip }, assets: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) })}
	for _, tt := range []struct {
		source, name, path, origin string
		code                       int
	}{
		{"100.64.0.2", host, "/", "", 200},
		{"100.64.0.3", host, "/", "", 403},
		{"100.64.0.2", "unrelated", "/", "", 403},
		{"100.64.0.2", host, "/screen", "", 403},
		{"100.64.0.2", host, "/screen", "http://unrelated", 403},
		{"100.64.0.2", host, "/screen?target=other", "http://" + host, 400},
		{"100.64.0.2", host, "/state", "", 404},
	} {
		req := httptest.NewRequest("GET", "http://"+tt.name+tt.path, nil)
		req.RemoteAddr = tt.source + ":2233"
		req.Header.Set("X-Forwarded-For", ip.String())
		if tt.origin != "" {
			req.Header.Set("Origin", tt.origin)
		}
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		if w.Code != tt.code {
			t.Errorf("%v got status %d", tt, w.Code)
		}
	}
	s.clients[ip] = "replaced"
	r := httptest.NewRequest("GET", "http://"+host+"/", nil)
	r.RemoteAddr = ip.String() + ":3222"
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal("device ID mismatch allowed")
	}
}

func TestDesktop(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	l := httptest.NewUnstartedServer(nil)
	host := l.Listener.Addr().String()
	ip := netip.MustParseAddr("100.64.0.2")
	s := relay{hosts: map[string]bool{host: true}, clients: map[netip.Addr]string{ip: "fixture"},
		matches: func(context.Context, peer) bool { return true },
		desktop: func(context.Context) (net.Conn, error) {
			a, b := net.Pipe()
			go func() { defer b.Close(); io.WriteString(b, "RFB 003.889\n"); io.Copy(b, b) }()
			return a, nil
		}, slots: make(chan struct{}, 1)}
	l.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.RemoteAddr = ip.String() + ":2233"
		s.ServeHTTP(w, r)
	})
	l.Start()
	defer l.Close()
	ws, _, err := websocket.Dial(ctx, strings.Replace(l.URL, "http", "ws", 1)+"/screen", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {l.URL}}})
	if err != nil {
		t.Fatal(err)
	}
	defer ws.CloseNow()
	for i, want := range []string{"RFB 003.889\n", "test reply"} {
		if i == 1 {
			if err := ws.Write(ctx, websocket.MessageBinary, []byte(want)); err != nil {
				t.Fatal(err)
			}
		}
		typ, data, err := ws.Read(ctx)
		if err != nil || typ != websocket.MessageBinary || string(data) != want {
			t.Fatalf("unexpected frame %q: %v", data, err)
		}
	}
}
