// Keep the Mac's resolution unchanged. Size the real noVNC container instead
// of transforming the canvas, so mouse, touch and Dock coordinates agree.
export function viewport({native,active,frame,tracking,point,clickAt,pointer,focus,prepare,follow}){
  const $=id=>document.getElementById(id)
  const session=$('session'), stage=$('stage'), display=$('display')
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
  let mode='fit', zoom=1, x=0, y=0, pan=false, drag, touch, full=false
  let width=0,height=0,w=0,h=0,fit=1,limit=8,noticeTimer,gestureZoom
  const resize=new ResizeObserver(()=>{if(active()){layout();requestAnimationFrame(pointer)}})
  const pixels=new MutationObserver(()=>{if(active())layout()})
  resize.observe(stage)
  function layout(){
    const c=frame()
    if(!c?.width||!c.height||!stage.clientWidth||!stage.clientHeight)return
    w=stage.clientWidth; h=stage.clientHeight
    fit=Math.min(w/c.width,h/c.height)
    const fill=Math.max(w/c.width,h/c.height)/fit
    limit=Math.max(8,fill,1/fit)
    const prev=zoom
    if(mode==='fit')zoom=1
    if(mode==='fill')zoom=fill
    if(mode==='pixels')zoom=1/fit
    if(mode!=='pixels')zoom=clamp(zoom,1,limit)
    if(prev!==zoom){x*=zoom/prev;y*=zoom/prev}
    width=c.width*fit*zoom;height=c.height*fit*zoom
    const dx=Math.max(0,(width-w)/2),dy=Math.max(0,(height-h)/2)
    $('hint').style.setProperty('--image-half',height/2+'px')
    $('hint').hidden=full||zoom!==1||h-height<165
    x=clamp(x,-dx,dx);y=clamp(y,-dy,dy)
    // Round outward so Fill never leaves a one-pixel gap at the far edge.
    display.style.width=Math.ceil(width)+'px'
    display.style.height=Math.ceil(height)+'px'
    display.style.left=(w/2-Math.ceil(width)/2+x)+'px'
    display.style.top=(h/2-Math.ceil(height)/2+y)+'px'
    display.style.pointerEvents=pan?'none':'auto'
    $('pan').setAttribute('aria-pressed',String(pan))
    $('zoomOut').disabled=zoom<=1.001
    $('zoomIn').disabled=zoom>=limit-.001
    for(const id of ['fit','fill','pixels'])$(id).setAttribute('aria-pressed',String(mode===id))
    $('quickFit').textContent=mode==='fit'?'Fill':'Fit'
    $('scale').textContent=Math.round(zoom*100)+'%'
    const map=$('map')
    map.style.aspectRatio=c.width+'/'+c.height
    const box=$('visible')
    box.style.width=Math.min(100,100*w/width)+'%'
    box.style.height=Math.min(100,100*h/height)+'%'
    box.style.left=(dx-x)*100/width+'%'
    box.style.top=(dy-y)*100/height+'%'
    pointer()
  }
  function notice(){
    $('hud').hidden=false
    clearTimeout(noticeTimer)
    noticeTimer=setTimeout(()=>$('hud').hidden=true,1200)
  }
  function select(value){
    mode=value;x=y=0;pan=false
    layout();notice();focus()
  }
  function zoomAt(value,ax=0,ay=0,bx=ax,by=ay){
    const next=clamp(value,1,limit)
    x=bx-(ax-x)*next/zoom;y=by-(ay-y)*next/zoom
    zoom=next;mode=zoom===1?'fit':'custom'
    if(zoom===1)pan=false
    layout();notice()
  }
  function move(dx,dy){x+=dx;y+=dy;layout();notice()}
  function screen(value){
    if(full===value)return
    if(value){
      prepare()
      if(pan)pan=false
    }
    full=value
    session.classList.toggle('immersive',full)
    native?.postMessage({type:'fullscreen',id:'screen',enabled:full})
    if(!native){
      if(full&&document.fullscreenEnabled)session.requestFullscreen?.().catch(()=>{})
      if(!full&&document.fullscreenElement===session)document.exitFullscreen().catch(()=>{})
    }
    if(full&&mode==='fit')mode='fill'
    if(!full&&mode==='fill')mode='fit'
    layout();focus()
  }
  document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&full)screen(false)})
  // Drag the floating controls to any corner to uncover a menu or window.
  const island=$('floating')
  let grab
  island.onpointerdown=e=>{
    grab={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}
    e.target.setPointerCapture(e.pointerId)
  }
  island.onpointermove=e=>{
    if(!grab||grab.id!==e.pointerId||Math.hypot(e.clientX-grab.x,e.clientY-grab.y)<10)return
    grab.moved=true
    const box=session.getBoundingClientRect()
    island.classList.toggle('west',e.clientX<box.left+box.width/2)
    island.classList.toggle('south',e.clientY>box.top+box.height/2)
  }
  island.addEventListener('click',e=>{
    if(grab?.moved&&e.detail){e.preventDefault();e.stopPropagation()}
    grab=null
  },true)
  $('expand').onclick=()=>screen(true)
  $('restore').onclick=()=>screen(false)
  $('quickFit').onclick=()=>select(mode==='fit'?'fill':'fit')
  for(const id of ['fit','fill','pixels'])$(id).onclick=()=>select(id)
  $('zoomOut').onclick=()=>{zoomAt(zoom/1.35);focus()}
  $('zoomIn').onclick=()=>{zoomAt(zoom*1.35);focus()}
  $('pan').onclick=()=>{
    follow(false)
    if(zoom===1)zoomAt(2)
    pan=!pan;layout();focus()
  }
  stage.onpointerdown=e=>{
    if(!pan||e.pointerType==='touch')return
    stage.setPointerCapture(e.pointerId)
    drag={x:e.clientX-x,y:e.clientY-y,id:e.pointerId}
  }
  stage.onpointermove=e=>{
    if(pan&&drag?.id===e.pointerId){x=e.clientX-drag.x;y=e.clientY-drag.y;layout();notice()}
  }
  stage.onpointerup=stage.onpointercancel=()=>drag=null
  const local=(cx,cy)=>{
    const box=stage.getBoundingClientRect()
    return [cx-box.left-w/2,cy-box.top-h/2]
  }
  function remote(cx,cy,clip=false){
    const c=frame(),r=c.getBoundingClientRect()
    if(!clip&&(cx<r.left||cx>=r.right||cy<r.top||cy>=r.bottom))return null
    return [(cx-r.left)*c.width/r.width,(cy-r.top)*c.height/r.height]
  }
  function pair(a,b){
    const [u,v]=local((a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2)
    return {u,v,d:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))}
  }
  function cancel(){
    if(touch?.dragging)point(...tracking().position,0)
    touch=null
  }
  // Consume touch before noVNC can reinterpret a pinch as a Mac Ctrl-wheel.
  // Mouse and Pencil events still use the viewer's native pointer handling.
  function handle(e){
    if(!active()||!frame())return
    if(e.cancelable)e.preventDefault()
    e.stopPropagation()
    const [a,b]=e.touches,t=touch
    if(e.type==='touchcancel'||e.touches.length>2){cancel();return}
    if(e.type==='touchstart'){
      if(b){
        cancel()
        touch={pair:pair(a,b),start:pair(a,b),target:tracking().on?tracking().position:remote((a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2),scroll:0}
      }else{
        touch={startX:a.clientX,startY:a.clientY,x:a.clientX,y:a.clientY,at:Date.now(),target:remote(a.clientX,a.clientY)}
      }
      return
    }
    if(!t)return
    if(e.type==='touchend'){
      touch=null
      if(t.pair){
        if(!t.kind&&t.target)clickAt(...t.target,4)
      }else if(t.dragging)point(...tracking().position,0)
      else if(!t.moved&&!pan){
        const target=tracking().on?tracking().position:t.target
        if(target)clickAt(...target,Date.now()-t.at>500?4:1)
      }
      return
    }
    if(t.pair&&b){
      const p=pair(a,b),prev=t.pair
      if(!t.kind){
        if(Math.abs(p.d-t.start.d)>5)t.kind='pinch'
        else if(Math.hypot(p.u-t.start.u,p.v-t.start.v)>9)t.kind='scroll'
        else return
      }
      if(t.kind==='pinch')zoomAt(zoom*p.d/prev.d,prev.u,prev.v,p.u,p.v)
      else if(t.target){
        t.scroll+=p.v-prev.v
        while(Math.abs(t.scroll)>=15){
          clickAt(...t.target,t.scroll>0?8:16)
          t.scroll-=Math.sign(t.scroll)*15
        }
      }
      t.pair=p
    }else if(!t.pair&&a){
      if(!t.moved&&Math.hypot(a.clientX-t.startX,a.clientY-t.startY)<5)return
      t.moved=true
      const dx=a.clientX-t.x,dy=a.clientY-t.y
      if(tracking().on){
        const speed=clamp(Math.hypot(dx,dy)/7,.55,Math.max(1,frame().width/width))
        const [u,v]=tracking().position
        point(Math.round(u+dx*speed),Math.round(v+dy*speed))
      }else if(pan||zoom>1.001)move(dx,dy)
      else if(t.target){
        if(!t.dragging){point(...t.target,1);t.dragging=true}
        point(...remote(a.clientX,a.clientY,true),1)
      }
      t.x=a.clientX;t.y=a.clientY
    }
  }
  for(const type of ['touchstart','touchmove','touchend','touchcancel'])
    stage.addEventListener(type,handle,{capture:true,passive:false})
  stage.addEventListener('wheel',e=>{
    if(!e.ctrlKey)return
    e.preventDefault();e.stopPropagation()
    zoomAt(zoom*Math.exp(-e.deltaY*.01),...local(e.clientX,e.clientY))
  },{capture:true,passive:false})
  for(const type of ['gesturestart','gesturechange','gestureend'])stage.addEventListener(type,e=>{
    e.preventDefault();e.stopPropagation()
    if(type==='gesturestart')gestureZoom=zoom
    if(type==='gesturechange'&&!touch&&gestureZoom&&e.scale)zoomAt(gestureZoom*e.scale)
    if(type==='gestureend')gestureZoom=null
  },{capture:true,passive:false})
  return {
    start(){
      mode='fit';zoom=1;x=y=0;pan=false;drag=null
      pixels.observe(frame(),{attributes:true,attributeFilter:['width','height']})
      layout()
    },
    stop(){cancel();pixels.disconnect();screen(false);clearTimeout(noticeTimer);$('hud').hidden=true},
    center(){x=y=0;layout()},
    direct(){pan=false;layout()},
    reveal(u,v){
      if(zoom<=1||!width||!height)return
      const c=frame(),a=x+(u/c.width-.5)*width,b=y+(v/c.height-.5)*height
      const mx=Math.max(0,w/2-28),my=Math.max(0,h/2-28)
      const dx=clamp(a,-mx,mx)-a,dy=clamp(b,-my,my)-b
      if(dx||dy){x+=dx;y+=dy;layout()}
    }
  }
}
