// Black-box rendering and input test. Entirely local, with no connection to port 5900.
'use strict';
const assert = require('node:assert/strict');
const { getDiffieHellman } = require('node:crypto');
const { once } = require('node:events');
const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { resolve, extname, sep } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { gestures, pinch, pan } = require('./viewport.cjs');
const { chromium, webkit } = require('playwright');
const { WebSocketServer } = require('ws');

const web = resolve(__dirname, '../Web');
const user = 'fixture-user';
const password = 'dummy-test-only';
const width = 1920, height = 1080;
const pixel = [28, 96, 188, 255];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const u16 = n => [n >> 8, n & 255];

function serve(req, res) {
    const path = new URL(req.url, 'http://localhost').pathname;
    const file = resolve(web, path === '/' ? 'index.html' : path.slice(1));
    const type = mime[extname(file)];
    if (!file.startsWith(web + sep) || !type) return res.writeHead(404).end();
    readFile(file).then(data => {
        res.writeHead(200, {
            'Content-Type': type,
            'Content-Security-Policy': "connect-src 'self' ws://127.0.0.1:*"
        }).end(data);
    }).catch(() => res.writeHead(404).end());
}

// This small fixture understands only the frames sent by the bundled viewer.
// It checks the ARD response's envelope, never decrypts or logs credentials,
// and always accepts a correctly shaped dummy response.
function fakeDesktop(socket, seen) {
    const group = getDiffieHellman('modp14');
    const prime = group.getPrime();
    let step = 'version';
    socket.on('close', () => { seen.closed = true; });
    socket.on('message', data => {
        switch (step) {
        case 'version':
            assert.equal(data.toString(), 'RFB 003.008\n');
            step = 'security';
            return socket.send(Buffer.from([3, 1, 2, 30]));
        case 'security':
            assert.deepEqual([...data], [30]);
            step = 'response';
            return socket.send(Buffer.concat([
                Buffer.from([0, 2, ...u16(prime.length)]), prime, group.generateKeys()
            ]));
        case 'response':
            assert.equal(data.length, 128 + prime.length);
            assert.ok(!data.includes(password) && !data.includes(user));
            seen.ard = true;
            step = 'init';
            return socket.send(Buffer.alloc(4));
        case 'init':
            assert.equal(data.length, 1);
            step = 'session';
            return socket.send(Buffer.concat([
                Buffer.from([...u16(width), ...u16(height), 32, 24, 0, 1,
                    0, 255, 0, 255, 0, 255, 0, 8, 16, 0, 0, 0, 0, 0, 0, 7]),
                Buffer.from('Fixture')
            ]));
        case 'session':
            if (data[0]===4) (seen.keys??=[]).push([data.readUInt32BE(4),data[1]]);
            if (data[0] === 3 && !seen.frame) {
                seen.frame = true;
                // Split the raw image at a non-pixel boundary.
                const header = Buffer.from([0, 0, 0, 1, 0, 0, 0, 0,
                    ...u16(width), ...u16(height), 0, 0, 0, 0]);
                const body = Buffer.alloc(width * height * 4, Buffer.from(pixel));
                socket.send(Buffer.concat([header, body.subarray(0, 239)]));
                for (let i = 239; i < body.length; i += 32768) socket.send(body.subarray(i, i + 32768));
            } else if (data[0] === 5) {
                assert.ok(data.readUInt16BE(2) < width && data.readUInt16BE(4) < height);
                if (data[1]===1) seen.lastPoint=[data.readUInt16BE(2),data.readUInt16BE(4)];
                if (data[1] === 1) seen.clicks = (seen.clicks || 0) + 1;
                if (data[1] === 0 && seen.clicks) seen.up = true;
            } else if (data[0] === 4 && data.readUInt32BE(4) === 65307) {
                if (data[1]) seen.escDown = true;
                if (!data[1] && seen.escDown) seen.escUp = true;
            } else if (data[0] === 4 && data.readUInt32BE(4) === 97) {
                if (data[1]) seen.keyDown = true;
                if (!data[1] && seen.keyDown) seen.keyUp = true;
            }
        }
    });
    socket.send(Buffer.from('RFB 003.889\n'));
}

// Replace only the native end of the bridge. Test the app's real JS channel.
function installNativeShim() {
    const sockets = new Map();
    const postMessage = ({ id, type, data }) => {
        if (type === 'open') {
            const ws = new WebSocket('ws://' + location.host + '/screen');
            sockets.set(id, ws);
            ws.binaryType = 'arraybuffer';
            ws.onopen = () => window.harborEvent(id, 'open', '');
            ws.onmessage = ({ data }) => {
                const bytes = new Uint8Array(data);
                const text = btoa(String.fromCharCode(...bytes));
                window.harborEvent(id, 'data', text);
            };
            ws.onclose = () => {
                sockets.delete(id);
                window.harborEvent(id, 'close', '');
            };
        } else if (type === 'send') {
            sockets.get(id).send(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
        } else if (type === 'close') {
            sockets.get(id)?.close();
        }
    };
    window.webkit = { messageHandlers: { harbor: { postMessage } } };
}

async function check(engine, { mobile = false, native = false } = {}) {
    const seen = {};
    const errors = [];
    const browser = await engine.launch();
    const server = createServer(serve);
    const hub = new WebSocketServer({ server, path: '/screen' });
    try {
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const origin = 'http://127.0.0.1:' + server.address().port;
        hub.on('connection', (ws, req) => {
            if (req.headers.origin !== origin) return ws.close();
            fakeDesktop(ws, seen);
        });
        const page = await browser.newPage(mobile ? {
            viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true
        } : { viewport: { width: 1280, height: 800 } });
        await page.route('**/*', route => new URL(route.request().url()).origin === origin
            ? route.continue() : route.abort());
        if (native) await page.addInitScript(installNativeShim);
        if (mobile && !native) {
            // Exercise the browser backup's fallback for origins without SubtleCrypto.
            await page.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }));
        }
        page.setDefaultTimeout(15000);
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(origin);
        if (mobile && !native) {
            assert.equal(await page.evaluate(() => typeof crypto.subtle), 'undefined');
        }
        if(native) await page.fill('#host','100.64.0.5');
        await page.fill('#username', user);
        await page.fill('#password', password);
        await page.click('#connect');
        await page.waitForFunction(expected => {
            const canvas = document.querySelector('#display canvas');
            if (!canvas || !canvas.width || !canvas.height) return false;
            const actual = canvas.getContext('2d').getImageData(10, 10, 1, 1).data;
            return expected.every((v, i) => actual[i] === v);
        }, pixel);
        assert.ok(seen.ard && seen.frame);
        const target = page.locator('#display canvas').first();
        if (mobile) {
            if (native) await page.setViewportSize({width:1194,height:834});
            await page.tap('#fit');
            await delay(100);
            const before=await target.boundingBox();
            await gestures(page,'#display canvas',pinch);
            await gestures(page,'#display canvas',pan);
            await delay(150);
            const after=await target.boundingBox();
            assert.ok(Math.abs(after.width/before.width-2)<0.02);
            assert.ok(!seen.clicks&&!seen.keys,'Pinch and pan are local');
            const stage=await page.locator('#stage').boundingBox();
            const u=stage.x+stage.width/2, v=stage.y+stage.height/2;
            await page.touchscreen.tap(u,v);
            await delay(120);
            assert.ok(Math.abs(seen.lastPoint[0]-(u-after.x)*width/after.width)<5,'Zoomed tap horizontal mapping');
            assert.ok(Math.abs(seen.lastPoint[1]-(v-after.y)*height/after.height)<5,'Zoomed tap vertical mapping');
            await page.tap('#fit');
            await page.tap('#keyboard');
            await page.keyboard.insertText('a');
            await page.tap('#keyboard');
        } else {
            await target.click();
            await page.keyboard.press('a');
        }
        for (let i = 0; i < 100 && (!seen.up || !seen.keyUp); i++) await delay(20);
        assert.ok(seen.clicks === 1 && seen.up, 'Pointer press and release');
        assert.ok(seen.keyDown && seen.keyUp, 'Keyboard press and release');
        await page.click('#dock');
        await page.waitForSelector('#dockImage',{state:'visible'});
        const rect=await page.locator('#strip').boundingBox();
        const cx=rect.x+rect.width/2,cy=rect.y+rect.height/2;
        if (mobile) await page.touchscreen.tap(cx,cy); else await page.mouse.click(cx,cy);
        await page.waitForSelector('#tray',{state:'hidden'});
        await delay(120);
        assert.ok(Math.abs(seen.lastPoint[0]-960)<=2&&Math.abs(seen.lastPoint[1]-1059)<=3, 'Dock mapped to native framebuffer pixels: '+seen.lastPoint);
        assert.equal(seen.clicks,2);
        await page.click('#track');
        if(mobile) await page.tap('#pad');else await page.click('#pad');
        await delay(100);
        assert.equal(seen.clicks,3,'Trackpad tap');
        await page.click('#track');
        seen.keys=[];
        if(mobile) await page.tap('#search'); else await page.click('#search');
        assert.equal(await page.evaluate(()=>document.activeElement.id),'type');
        await page.keyboard.insertText('s');
        await page.keyboard.press('Enter');
        await delay(200);
        assert.deepEqual(seen.keys,[[65515,1],[32,1],[32,0],[65515,0],[115,1],[115,0],[65293,1],[65293,0]],'Spotlight and typing');
        await page.click('[data-key="65307"]');
        for (let i = 0; i < 100 && !seen.escUp; i++) await delay(20);
        assert.ok(seen.escDown && seen.escUp, 'Esc toolbar key');
        await page.click('#view');
        assert.equal(await page.getAttribute('#view', 'aria-pressed'), 'true');
        if (mobile) await target.tap();
        else await target.click();
        await delay(300);
        for(const id of ['dock','search','track','keyboard'])assert.ok(await page.isDisabled('#'+id));
        assert.equal(seen.clicks, 3, 'View-only mode blocked a click');
        await page.click('#disconnect');
        await page.waitForSelector('#connect', { state: 'visible' });
        for (let i = 0; i < 100 && !seen.closed; i++) await delay(20);
        assert.ok(seen.closed, 'Viewer closed the session');
        assert.equal(await page.inputValue('#password'), '', 'Password cleared');
        for (const store of ['localStorage', 'sessionStorage']) {
            assert.ok(!await page.evaluate(([s, pw]) => JSON.stringify(window[s]).includes(pw), [store, password]));
        }
        assert.deepEqual(errors, []);
        console.log('PASS', engine.name(), native ? 'native JS bridge shim' : 'web', seen);
    } catch (error) {
        console.error('Events received:', seen, 'Page errors:', errors);
        throw error;
    } finally {
        await browser.close();
        for (const ws of hub.clients) ws.terminate();
        hub.close();
        server.closeAllConnections();
        server.close();
    }
}

(async () => {
    await check(chromium);
    await check(webkit, { mobile: true });
    await check(webkit, { mobile: true, native: true });
})().catch(error => { console.error(error); process.exitCode = 1; });
