import { dirname } from "node:path";
import { build } from 'esbuild'
import { readFile,writeFile } from 'node:fs/promises'
// Bundle a single classic script for WKWebView's file origin. Keep patches
// here so a clean npm ci always recreates the same noVNC integration.
const adapter = {
  name:'harbor',
  setup(b) {
    b.onLoad({filter:/novnc\/core\/(util\/browser|rfb|input\/keyboard|crypto\/aes)\.js$/},async ({path})=>{
      let contents=await readFile(path,'utf8')
      function replace(from,to) {
        const edited=contents.replace(from,to)
        if(edited===contents) throw Error('Check noVNC update: '+path)
        contents=edited
      }
      if(path.endsWith('browser.js')) replace('await _checkWebCodecsH264DecodeSupport()', 'false')
      if(path.endsWith('rfb.js')){
        // Do not merge taps on adjacent 19-point Dock icons into a double click.
        replace('const DOUBLE_TAP_THRESHOLD = 50;', 'const DOUBLE_TAP_THRESHOLD = 3;')
        // Mac account authentication only. Never downgrade to legacy VNC.
        replace(/const clientTypes = \[[\s\S]*?\];/, 'const clientTypes = [securityTypeARD];')
        replace('this._rfbAuthScheme = this._sock.rQshift32();', "return this._fail('Mac authentication requires RFB 3.7+');")
        replace('if (!window.isSecureContext)', 'if (!window.crypto?.getRandomValues)')
        replace('this._rfbCredentials.ardCredentials = null;', "this._rfbCredentials.username = this._rfbCredentials.password = ''; this._rfbCredentials.ardCredentials = null;")
      }
      // noVNC defaults to mapping Apple Command to Linux Alt.
      if(path.endsWith('keyboard.js')) replace(/if \(browser.isMac\(\) \|\| browser.isIOS\(\)\) \{\s*switch \(keysym\)/,'if (false) { switch (keysym)')
      if(path.endsWith('aes.js')) {
        // Apple's ARD handshake requires AES-ECB. WebCrypto isn't present
        // on HTTP origins even inside a private WireGuard network.
        contents="import {ecb} from '@noble/ciphers/aes.js';\n"+contents
        replace('this._key = await window.crypto.subtle.importKey(', 'if(!window.crypto.subtle){this._fallback = ecb(key,{disablePadding:true});return;} this._key = await window.crypto.subtle.importKey(')
        replace('const x = new Uint8Array(plaintext);','if(this._fallback) return this._fallback.encrypt(new Uint8Array(plaintext)); const x = new Uint8Array(plaintext);')
      }
      return {contents,resolveDir:dirname(path)}
    })
  }
}
const files=['../LICENSE','@novnc/novnc/LICENSE.txt','@novnc/novnc/docs/LICENSE.MPL-2.0','@novnc/novnc/vendor/pako/LICENSE','@noble/ciphers/LICENSE']
await writeFile('NOTICE.txt','Harbor uses noVNC 1.7.0. Source: https://github.com/novnc/noVNC/tree/v1.7.0\nHarbor source, MPL changes and build instructions: https://github.com/Princeu3/harbor-remote (Client/build.mjs and package-lock.json).\n'+(await Promise.all(files.map(f=>readFile(f==='../LICENSE'?f:'node_modules/'+f,'utf8')))).join('\n')+'\n'+(await readFile('node_modules/@novnc/novnc/core/crypto/des.js','utf8')).split('/* eslint-disable')[0])
const notices = await readFile('NOTICE.txt','utf8')
await writeFile('NOTICE.txt',notices.replace(/[ \t]+$/gm,'').trimEnd()+'\n')
await build({entryPoints:['main.js'],outfile:'../Web/app.js',loader:{'.txt':'text'},format:'iife',bundle:true,minify:true,target:'safari17',plugins:[adapter],banner:{js:'/*! Harbor includes noVNC (MPL 2.0), pako and @noble/ciphers (MIT). See Client/NOTICE.txt. */'}})
