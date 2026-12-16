import { practice } from './demo.js'
import { library, validAddress } from './library.js'
import notices from './NOTICE.txt'
import RFB from '@novnc/novnc'
import keys from './node_modules/@novnc/novnc/core/input/keysymdef.js'

const $=id=>document.getElementById(id)
const native=window.webkit?.messageHandlers?.harbor
library(native)
$('notice').textContent=notices
$('guide').onclick=()=>$('tips').showModal()
let nextId=0, channel, demo=false, lastError=''

// noVNC accepts a WebSocket-shaped byte stream. WKWebView has no remote origin.
function makeChannel(){
  const id=String(++nextId)
  const post=(type,data='')=>native.postMessage({type,id,data})
  const transport={
    id, binaryType:'arraybuffer', protocol:'', readyState:0,
    onopen:null, onmessage:null, onerror:null, onclose:null,
    send(bytes) {
      let raw=''
      for(let i=0;i<bytes.length;i+=16384) raw+=String.fromCharCode(...bytes.subarray(i,i+16384))
      post('send',btoa(raw))
    },
    close(){if(this.readyState<2){this.readyState=2;post('close')}}
  }
  channel=transport
  native.postMessage({id,type:'open',host:$('host').value.trim()})
  return transport
}
window.harborEvent=(id,type,data)=>{
  const c=channel
  if(!c||c.id!==id)return
  switch(type){
    case 'open': if(c.readyState===0){c.readyState=1;c.onopen?.()} break
    case 'data': {
      if(c.readyState!==1)return
      let bytes
      if(Uint8Array.fromBase64) bytes=Uint8Array.fromBase64(data)
      else {const s=atob(data);bytes=new Uint8Array(s.length);for(let i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i)}
      c.onmessage?.({data:bytes.buffer})
      break
    }
    case 'error': lastError=data; c.onerror?.(new Event('error'));break
    case 'close': c.readyState=3;channel=null;c.onclose?.({code:1000,reason:''});break
  }
}
let client, timer, online=false
const pressed=(id,bool)=>$(id).setAttribute('aria-pressed',String(bool))
function passwordVisible(show){
  $('password').type=show?'text':'password'
  $('eye').setAttribute('aria-label',show?'Hide password':'Show password')
  $('slash').style.display=show?'':'none'
}
$('eye').onclick=()=>passwordVisible($('password').type==='password')
$('help').onclick=$('more').onclick=()=>$('tips').showModal()
$('done').onclick=()=>$('tips').close()
function error(message){
  $('error').hidden=!message
  $('error').textContent=message
}
function busy(value){
  for(const id of ['saved','host','demo'])$(id).disabled=value
  $('username').disabled=$('password').disabled=$('eye').disabled=value
  $('connect').firstElementChild.textContent=value?'Cancel connection':'Connect'
  $('connect').classList.toggle('busy',value)
}
function end(message=''){
  closeControls()
  clearTimeout(timer)
  const current=client
  client=null;online=false
  current?.disconnect()
  demo=false
  $('session').classList.remove('demo')
  channel?.close()
  $('display').replaceChildren()
  $('session').hidden=true
  $('home').hidden=false
  $('tips').close()
  $('password').value=''
  $('type').blur()
  $('type').value=''
  passwordVisible(false)
  busy(false);error(message)
}
$('disconnect').onclick=()=>end()
window.addEventListener('pagehide',()=>end())
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && !native && !demo && client)end('Session closed while the page was hidden.')
})
const offline='Can’t reach your Mac. Check Tailscale and Screen Sharing, then try again.'
$('login').onsubmit=e=>{
  e.preventDefault()
  if(client){end();return}
  lastError=''
  if(native&&!validAddress($('host').value.trim())){
    error('Copy your Mac’s Tailscale IPv4 address, starting with 100.64 through 100.127.')
    return
  }
  const credentials={username:$('username').value.trim(),password:$('password').value}
  if(!credentials.username||Object.values(credentials).some(s=>new TextEncoder().encode(s).length>63)){
    error('Enter your Mac account name and password, up to 63 bytes each.');return
  }
  $('password').value=''
  passwordVisible(false)
  document.activeElement.blur()
  busy(true);error('')
  try {
    const transport=native?makeChannel():(location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/screen'
    const r=client=new RFB($('display'),transport,{shared:true,credentials})
    r.scaleViewport=true
    r.background='#101420'
    r.showDotCursor=true
    timer=setTimeout(()=>end(offline),20000)
    r.addEventListener('securityfailure',()=>{if(client===r)end('Sign-in failed. Check your Mac password and Screen Sharing permissions.')})
    r.addEventListener('credentialsrequired',()=>{if(client===r)end('Mac user authentication is unavailable.')})
    r.addEventListener('disconnect',()=>{if(client===r)end(lastError||(online?'Your screen sharing session ended.':offline))})
    r.addEventListener('connect',()=>{
      if(client!==r)return
      showSession(native?$('host').value.trim():location.hostname)
    })
  }catch{end(offline)}
}
function showSession(name){
  online=true;clearTimeout(timer)
  $('peer').textContent=name
  $('home').hidden=true
  $('session').hidden=false
  $('dockEdge').value='bottom'
  wide=demo
  $('size').textContent=wide?'Zoom':'Wider'
  resetMods();resetZoom();initControls()
  sizeSession();client.focus({preventScroll:true})
}
$('demo').onclick=()=>{
  if(client)return
  $('password').value=''
  demo=true
  $('session').classList.add('demo')
  client=practice($('display'))
  showSession('Demo')
}
$('connect').disabled=false
function sizeSession(){
  const v=window.visualViewport
  if(!v)return
  $('session').style.height=v.height+'px'
  $('session').style.top=v.offsetTop+'px'
}
window.visualViewport?.addEventListener('resize',sizeSession)
window.visualViewport?.addEventListener('scroll',sizeSession)
const mods=[...document.querySelectorAll('[data-mod]')]
function resetMods(){mods.forEach(m=>m.setAttribute('aria-pressed','false'))}
function key(sym){
  if(!online||client.viewOnly)return
  const held=mods.filter(m=>m.getAttribute('aria-pressed')==='true').map(m=>Number(m.dataset.mod))
  held.forEach(k=>client.sendKey(k,null,true))
  client.sendKey(sym)
  held.reverse().forEach(k=>client.sendKey(k,null,false))
  resetMods()
}
const input=$('type')
function focusDesktop(){if(online && document.activeElement!==input)client.focus({preventScroll:true})}
function typeOnMac(){
  if(!online||client.viewOnly)return
  closeDock()
  options(false)
  input.focus({preventScroll:true})
}
function command(code){
  if(!online||client.viewOnly)return
  resetMods()
  client.sendKey(0xffeb,null,true)
  client.sendKey(code)
  client.sendKey(0xffeb,null,false)
}
$('switch').onclick=()=>{command(65289);options(false);focusDesktop()}
$('search').onclick=()=>{typeOnMac();command(32)}
$('options').onclick=()=>{closeDock();input.blur();options($('extras').hidden)}
function options(value){$('extras').hidden=!value;pressed('options',value)}
$('keys').onmousedown=e=>e.preventDefault()
$('keys').addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')e.preventDefault()})
$('keyboard').onmousedown=e=>e.preventDefault()
mods.forEach(m=>m.onclick=()=>{
  if(!online||client.viewOnly)return
  m.setAttribute('aria-pressed',String(m.getAttribute('aria-pressed')!=='true'))
  typeOnMac()
})
document.querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>{key(Number(b.dataset.key));typeOnMac()})
document.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=()=>{command(b.dataset.cmd.charCodeAt(0));typeOnMac()})
$('keyboard').onclick=()=>{
  if(client.viewOnly)return
  if(document.activeElement===input){input.blur();focusDesktop()}
  else typeOnMac()
}
input.onfocus=()=>{input.value=' ';pressed('keyboard',true);$('keys').hidden=false;input.setSelectionRange(1,1)}
input.onblur=()=>{pressed('keyboard',false);input.value=' ';$('keys').hidden=true;resetMods()}
input.onkeydown=e=>{
  const code={Enter:65293,Tab:65289,Escape:65307,Backspace:65288,ArrowLeft:65361,ArrowRight:65363,ArrowUp:65362,ArrowDown:65364}[e.key]
  if(code&&!e.isComposing){e.preventDefault();key(code)}
}
input.onbeforeinput=e=>{
  if(e.inputType==='insertLineBreak'||e.inputType==='insertParagraph'){e.preventDefault();key(65293)}
}
input.oninput=e=>{
  if(e.isComposing)return
  if(e.inputType?.startsWith('delete'))key(65288)
  else for(const ch of (e.data??input.value.slice(1)).slice(0,1024)){
    key(ch==='\n'?65293:ch==='\t'?65289:keys.lookup(ch.codePointAt(0)))
  }
  input.value=' '
}
function controlAccess(){
  for(const id of ['dock','track','search','keyboard','rightClick','switch'])$(id).disabled=client.viewOnly
  $('center').disabled=!tracking
  pressed('view',client.viewOnly)
}
$('view').onclick=()=>{
  closeControls()
  client.viewOnly=!client.viewOnly
  controlAccess()
  focusDesktop()
}
const stage=$('stage'),display=$('display')
let zoom=1,pan=false,x=0,y=0,drag
function layout(){
  const clamp=(n,limit)=>Math.max(-limit,Math.min(limit,n))
  x=clamp(x,stage.clientWidth*(zoom-1)/2)
  y=clamp(y,stage.clientHeight*(zoom-1)/2)
  // Size the actual noVNC viewport so pointer coordinates stay accurate.
  display.style.width=display.style.height=zoom*100+'%'
  display.style.left='calc('+((1-zoom)*50)+'% + '+x+'px)'
  display.style.top='calc('+((1-zoom)*50)+'% + '+y+'px)'
  display.style.pointerEvents=pan?'none':'auto'
  $('zoom').textContent=zoom===1?'Fit':zoom+'×'
  pressed('pan',pan);positionPointer()
}
function resetZoom(){zoom=1;x=y=0;pan=false;drag=null;layout()}
$('zoom').onclick=()=>{zoom=zoom===1?2:zoom===2?3:1;if(zoom===1)resetZoom();else layout();focusDesktop()}
$('pan').onclick=()=>{setTrack(false);if(zoom===1)zoom=2;pan=!pan;layout();focusDesktop()}
stage.onpointerdown=e=>{
  if(!pan)return
  stage.setPointerCapture(e.pointerId)
  drag={x:e.clientX-x,y:e.clientY-y,id:e.pointerId}
}
stage.onpointermove=e=>{if(pan&&drag?.id===e.pointerId){x=e.clientX-drag.x;y=e.clientY-drag.y;layout()}}
stage.onpointerup=stage.onpointercancel=()=>drag=null
new ResizeObserver(()=>{if(online){layout();requestAnimationFrame(positionPointer)}}).observe(stage)

// Dock and trackpad coordinates are framebuffer pixels. Keep the conversion
// here, separate from the scaled view, to make even the last row clickable.
const frame=()=>display.querySelector('canvas')
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
let tracking=false,px=0,py=0,dockTimer,firstDock=true
function point(x,y,mask=0){
  const c=frame()
  if(!online||client.viewOnly||!c?.width||!c.height)return
  px=clamp(Math.floor(x),0,c.width-1)
  py=clamp(Math.floor(y),0,c.height-1)
  if(demo)client.pointer(px,py,mask)
  else RFB.messages.pointerEvent(client._sock,px,py,mask)
  positionPointer()
}
function clickAt(x,y,mask=1){
  point(x,y);point(x,y,mask);point(x,y)
}
function positionPointer(){
  if(!tracking||!frame())return
  const c=frame(),rect=c.getBoundingClientRect(),box=stage.getBoundingClientRect()
  $('point').style.left=(rect.left-box.left+px*rect.width/c.width)+'px'
  $('point').style.top=(rect.top-box.top+py*rect.height/c.height)+'px'
}
function center(){
  const c=frame()
  if(!c)return
  x=0;y=0;layout()
  px=c.width/2;py=c.height/2
  if(tracking)point(px,py)
}
$('center').onclick=center
$('rightClick').onclick=()=>{
  if(!tracking)setTrack(true)
  clickAt(px,py,4)
}
const strip=$('strip'),crop=$('dockImage'),ctx=crop.getContext('2d')
let wide=true
$('dockEdge').onchange=()=>{firstDock=true;paintDock()}
$('size').onclick=()=>{
  wide=!wide
  $('size').textContent=wide?'Zoom':'Wider'
  firstDock=true
  paintDock()
}
function paintDock(){
  const c=frame()
  if(!online||!c?.width||!c.height||$('tray').hidden)return
  const edge=$('dockEdge').value
  const horizontal=edge==='bottom'
  const length=horizontal?c.width:c.height
  const rows=Math.min(c.width,c.height,Math.max(42,Math.round(c.height*(wide?96:42)/1080)))
  if(crop.width!==length||crop.height!==rows){crop.width=length;crop.height=rows}
  const height=window.innerHeight<460?86:112
  crop.style.height=height+'px'
  crop.style.width=(height*length/rows)+'px'
  if(horizontal)ctx.drawImage(c,0,c.height-rows,c.width,rows,0,0,c.width,rows)
  else {
    ctx.save()
    ctx.setTransform(0,-1,1,0,0,rows)
    ctx.drawImage(c,edge==='left'?0:c.width-rows,0,rows,length,0,0,rows,length)
    ctx.restore()
  }
  if(firstDock){strip.scrollLeft=(strip.scrollWidth-strip.clientWidth)/2;firstDock=false}
}
function closeDock(){
  clearInterval(dockTimer)
  $('tray').hidden=true;pressed('dock',false)
  ctx.clearRect(0,0,crop.width,crop.height)
}
$('closeDock').onclick=closeDock
$('dock').onclick=()=>{
  if(!$('tray').hidden){closeDock();return}
  if(client.viewOnly)return
  input.blur();options(false);setTrack(false);resetZoom()
  $('tray').hidden=false;pressed('dock',true)
  paintDock();dockTimer=setInterval(paintDock,120)
}
$('left').onclick=()=>strip.scrollBy({left:-strip.clientWidth*.8,behavior:'smooth'})
$('right').onclick=()=>strip.scrollBy({left:strip.clientWidth*.8,behavior:'smooth'})
crop.onclick=e=>{
  const rect=crop.getBoundingClientRect(),c=frame()
  if(!c||client.viewOnly||!rect.width||!rect.height)return
  const edge=$('dockEdge').value
  const along=(e.clientX-rect.left)*crop.width/rect.width
  const across=(e.clientY-rect.top)*crop.height/rect.height
  const X=edge==='bottom'?along:(edge==='left'?crop.height:c.width)-across-1
  const Y=edge==='bottom'?c.height-crop.height+across:along
  clickAt(X,Y);closeDock();focusDesktop()
}

const pad=$('pad'),fingers=new Map()
let gesture=null
function setTrack(value){
  tracking=value;fingers.clear();gesture=null
  $('point').hidden=pad.hidden=!value
  pressed('track',value)
  if(value){pan=false;layout();positionPointer()}
  if(client)controlAccess()
}
$('track').onclick=()=>{
  if(client.viewOnly)return
  input.blur();closeDock();options(false)
  setTrack(!tracking)
  if(tracking)point(px,py)
}
pad.onpointerdown=e=>{
  if(!tracking)return
  pad.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,[e.clientX,e.clientY])
  if(fingers.size===1)gesture={started:Date.now(),moved:0,count:1,scroll:0}
  else gesture.count=fingers.size
}
pad.onpointermove=e=>{
  if(!gesture||!fingers.has(e.pointerId))return
  const [a,b]=fingers.get(e.pointerId)
  const dx=e.clientX-a,dy=e.clientY-b
  fingers.set(e.pointerId,[e.clientX,e.clientY])
  const distance=Math.hypot(dx,dy)
  gesture.moved+=distance
  if(gesture.count>1){
    gesture.scroll+=dy/2
    if(Math.abs(gesture.scroll)>12){clickAt(px,py,gesture.scroll>0?8:16);gesture.scroll=0}
  }else if(gesture.moved>3){
    const c=frame()
    const speed=clamp(distance/7,.45,Math.max(1,c.width/Math.max(1,c.getBoundingClientRect().width)))
    point(Math.round(px+dx*speed),Math.round(py+dy*speed))
  }
}
pad.onpointerup=e=>{
  fingers.delete(e.pointerId)
  if(!gesture||fingers.size)return
  if(gesture.moved<=5)clickAt(px,py,gesture.count>1||Date.now()-gesture.started>500?4:1)
  gesture=null
}
pad.onpointercancel=()=>{gesture=null;fingers.clear()}
function closeControls(){
  input.blur();closeDock();options(false);setTrack(false);resetMods()
}
function initControls(){
  closeControls();firstDock=true
  const c=frame()
  px=c.width/2;py=c.height/2
  controlAccess()
}
