import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createBridge } from './server.js';

const host = '127.0.0.1';
const authority = host + ':8787';
const origin = 'http://' + authority;

async function listen(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}

function get(port, path = '/', headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request({ host, port, path, method, headers: { Host: authority, ...headers } }, res => {
      let body = '';
      res.on('data', bytes => { body += bytes; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('Defaults to loopback. Rejects missing and invalid private configuration', async () => {
  const bridge = await createBridge();
  assert.equal(bridge.host, host);
  for (const config of [{}, {bind:'100.64.0.5'}, {bind:'0.0.0.0', allow:['100.64.0.9']},
    {bind:'100.64.0.5',allow:['192.168.0.10']}, {bind:'100.64.0.5',allow:['100.128.0.1']}]) {
    await assert.rejects(createBridge({local:false,...config}), /HARBOR_BIND/);
  }
});

test('Private mode does not serve unlisted peers', async t => {
  const bridge = await createBridge({local:false,bind:'100.64.0.5',allow:['100.64.0.9'],web:import.meta.dirname});
  assert.equal(bridge.host, '100.64.0.5');
  // Bind just this test instance on loopback, preserving its production policy.
  const port = await listen(bridge.server);
  t.after(bridge.stop);
  assert.equal((await get(port, '/', { Host: bridge.host + ':8787' })).status, 403);
});

test('Loopback bridge with a dummy binary echo desktop', { timeout: 10000 }, async t => {
  const temp = await mkdtemp(join(tmpdir(), 'harbor-test-'));
  const web = join(temp, 'Web');
  t.after(() => rm(temp, { recursive: true, force: true }));
  await mkdir(web);
  await writeFile(join(web, 'index.html'), 'fixture');
  await writeFile(join(web, 'script.js'), 'test');
  await writeFile(join(temp, 'outside.html'), 'hidden');
  await symlink(join(temp, 'outside.html'), join(web, 'symlink.html'));

  const desktop = createServer(stream => {
    stream.on('error', () => stream.destroy());
    stream.pipe(stream);
  });
  const echoPort = await listen(desktop);
  let connections = 0;
  const bridge = await createBridge({ local: true, web, connect() {
    connections++;
    return createConnection({ host, port: echoPort });
  } });
  const port = await listen(bridge.server);
  t.after(() => { bridge.stop(); desktop.close(); });
  assert.equal(bridge.host, host);

  await t.test('GET, HEAD and browser policies', async () => {
    const res = await get(port);
    assert.equal(res.status, 200);
    assert.equal(res.body, 'fixture');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.match(res.headers['content-security-policy'], /script-src 'self';/);
    assert.equal((await get(port, '/script.js?v=3')).body, 'test');
    assert.equal((await get(port, '/', {}, 'HEAD')).body, '');
    assert.equal((await get(port, '/', {}, 'POST')).status, 405);
  });

  await t.test('file confinement and HTTP access checks', async () => {
    for (const path of ['/../outside.html', '/%2e%2e/outside.html', '/symlink.html', '/.env', '//index.html']) {
      assert.equal((await get(port, path)).status, 404);
    }
    assert.equal((await get(port, '/', { Host: 'localhost:8787' })).status, 403);
    assert.equal((await get(port, '/', { Origin: 'https://example.org' })).status, 403);
  });

  function connect(path = '/screen', headers = {}) {
    const fields = { Host: authority, Origin: origin, ...headers };
    if (!fields.Origin) delete fields.Origin;
    return new WebSocket('ws://' + host + ':' + port + path, { headers: fields });
  }

  await t.test('bad host, origin or route never opens a desktop connection', async () => {
    for (const args of [
      ['/other'], ['/screen?target=other'],
      ['/screen', { Host: 'localhost:8787' }], ['/screen', { Origin: 'null' }],
      ['/screen', { Origin: undefined }], ['/screen', { Origin: 'https://example.org' }]
    ]) {
      const [error] = await once(connect(...args), 'error');
      assert.match(error.message, /403/);
    }
    assert.equal(connections, 0);
  });

  await t.test('binary stream handles fragmented data and backpressure', async () => {
    const ws = connect();
    await once(ws, 'open');
    const input = Buffer.alloc(1024 * 1024, 0x8a);
    input.write('RFB 003.889\n');
    const chunks = [];
    let count = 0;
    const result = new Promise((resolve, reject) => {
      ws.on('error', reject);
      ws.on('message', (bytes, binary) => {
        if (!binary) return reject(new Error('Expected binary'));
        chunks.push(bytes);
        count += bytes.length;
        if (count >= input.length) resolve(Buffer.concat(chunks));
      });
    });
    ws.send(input);
    assert.deepEqual(await result, input);
    ws.close();
    await once(ws, 'close');
    assert.equal(connections, 1);
  });

  await t.test('text frames are refused', async () => {
    const ws = connect();
    await once(ws, 'open');
    ws.send('unexpected text');
    const [code] = await once(ws, 'close');
    assert.equal(code, 1003);
  });
});
