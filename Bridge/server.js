import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isIPv4, createConnection } from 'node:net';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';

export function privateAddress(ip) {
  if (!ip || !isIPv4(ip)) return false;
  const [first, second] = ip.split('.').map(Number);
  return first === 100 && second >= 64 && second <= 127;
}

const LOOPBACK = '127.0.0.1';
const PORT = 8787;
const WEB = fileURLToPath(new URL('../Web/', import.meta.url));
const mime = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.json': 'application/json'
}));

function openDesktop() {
  return createConnection({ host: LOOPBACK, port: 5900 });
}

// Binary RFB frames pass through unchanged. The browser handles Mac authentication.
function relay(ws, desktop) {
  desktop.setNoDelay(true);
  desktop.setKeepAlive(true, 30000);
  let alive = true;
  const heartbeat = setInterval(() => {
    if (!alive) return ws.terminate();
    if (ws.readyState === WebSocket.OPEN) {
      alive = false;
      ws.ping();
    }
  }, 30000);
  ws.on('pong', () => { alive = true; });

  ws.on('message', (bytes, binary) => {
    if (ws.readyState !== WebSocket.OPEN || desktop.destroyed) return;
    if (!binary) {
      desktop.destroy();
      ws.close(1003, 'Binary only');
      return;
    }
    if (!desktop.write(bytes)) ws.pause();
  });
  desktop.on('drain', () => ws.resume());
  desktop.on('data', bytes => {
    if (ws.readyState !== WebSocket.OPEN) return;
    // Limit queued framebuffer data on slow mobile connections.
    if (ws.bufferedAmount > 512 * 1024) desktop.pause();
    ws.send(bytes, { binary: true }, error => {
      if (error) return ws.terminate();
      if (desktop.isPaused() && ws.bufferedAmount < 256 * 1024) desktop.resume();
    });
  });

  ws.on('error', () => desktop.destroy());
  ws.on('close', () => {
    clearInterval(heartbeat);
    desktop.destroy();
  });
  desktop.on('error', () => ws.close(1011, 'Screen Sharing unavailable'));
  desktop.on('close', () => ws.close(1000, 'Screen Sharing closed'));
}

async function asset(root, url) {
  const path = url.split('?', 1)[0];
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (!path.startsWith('/') || !name.split('/').every(part => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part))) {
    return null;
  }
  const type = mime.get(extname(name));
  if (!type) return null;
  const file = await realpath(join(root, name));
  if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) return null;
  return { type, body: await readFile(file) };
}

// The CLI fixes the web root and upstream. Tests supply local fixtures in-process.
export async function createBridge({ local = true, bind, allow = [], web = WEB, connect = openDesktop } = {}) {
  const root = await realpath(web);
  if (!local && (!privateAddress(bind) || !allow.length || !allow.every(privateAddress))) {
    throw new Error("Set HARBOR_BIND to the Mac's Tailscale IPv4 and HARBOR_ALLOW to the permitted client IPv4 addresses.");
  }
  const host = local ? LOOPBACK : bind;
  const authority = host + ':' + PORT;
  const origin = 'http://' + authority;
  const peers = new Set(local ? [LOOPBACK] : [bind, ...allow]);
  const csp = [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:", "font-src 'self'", "manifest-src 'self'",
    "connect-src 'self' ws://" + authority + "/screen", "frame-ancestors 'none'",
    "base-uri 'none'", "form-action 'none'"
  ].join('; ');

  function allowed(req, upgrade) {
    const headers = req.headersDistinct;
    return peers.has(req.socket.remoteAddress) &&
      headers.host?.length === 1 && headers.host[0] === authority &&
      ((!upgrade && !headers.origin) || (headers.origin?.length === 1 && headers.origin[0] === origin));
  }

  const server = createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    if (!allowed(req, false)) return res.writeHead(403).end();
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    const found = await asset(root, req.url).catch(() => null);
    if (!found) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': found.type, 'Content-Length': found.body.length });
    res.end(req.method === 'GET' ? found.body : undefined);
  });
  server.maxConnections = 32;
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  const sockets = new WebSocketServer({
    noServer: true, perMessageDeflate: false, maxPayload: 4 * 1024 * 1024,
    closeTimeout: 3000
  });
  server.on('upgrade', (req, socket, head) => {
    if (!allowed(req, true) || req.url !== '/screen' || sockets.clients.size >= 4) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(req, socket, head, ws => relay(ws, connect()));
  });
  function stop() {
    for (const ws of sockets.clients) ws.terminate();
    server.close();
    server.closeAllConnections();
  }
  return { server, host, stop };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || !['--local','--tailscale'].includes(args[0]))) {
    console.error('Usage: node server.js [--local | --tailscale]');
    process.exit(1);
  }
  const { server, host, stop } = await createBridge({
    local: args[0] !== '--tailscale',
    bind: process.env.HARBOR_BIND,
    allow: (process.env.HARBOR_ALLOW || '').split(',').map(s => s.trim()).filter(Boolean)
  });
  server.on('error', err => {
    console.error('Harbor could not listen on %s:%d (%s). Check Tailscale and port availability.', host, PORT, err.code);
    process.exitCode = 1;
    stop();
  });
  server.listen(PORT, host, () => console.log('Harbor ready at http://%s:%d/', host, PORT));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
