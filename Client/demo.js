// A self-contained practice desktop. No sockets, remote credentials or storage.
export function practice(display) {
  const canvas=document.createElement('canvas')
  canvas.width=1280;canvas.height=800
  canvas.className='demoCanvas'
  canvas.tabIndex=0
  canvas.setAttribute('aria-label','Offline practice desktop')
  display.append(canvas)
  const g=canvas.getContext('2d')
  const apps=['Notes','Mail','Calendar','Music','Photos','Clock','Files']
  const colors=['#d28c12','#3678da','#db4759','#d6498d','#177969','#384367','#795acf']
  const icons=['✎','✉','17','♫','✿','◷','▤']
  const wallpaper=new Image()
  let current=0,search=false,query='',note='',command=false,selection=0
  function rect(x,y,w,h,r,color){
    g.fillStyle=color;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()
  }
  function label(text,x,y,size,color='#182344',weight=500){
    g.fillStyle=color;g.font=weight+' '+size+'px -apple-system, sans-serif';g.fillText(text,x,y)
  }
  const matches=()=>apps.filter(a=>a.toLowerCase().includes(query.toLowerCase()))
  function draw(){
    rect(0,0,1280,800,0,'#a1bcf6')
    if(wallpaper.naturalWidth)g.drawImage(wallpaper,0,-100,1280,996)
    rect(0,0,1280,32,0,'#ffffffb0')
    label('Harbor     '+apps[current]+'     File     Edit     View',20,22,17)
    label('Offline demo',1140,22,17)
    rect(277,143,726,420,22,'#ffffffef')
    ;['#f27363','#ffc550','#68be89'].forEach((color,i)=>rect(302+i*24,165,15,15,8,color))
    label(apps[current],575,184,23,'#5b6986')
    label(current===0?'Welcome to Harbor':apps[current]+' is open',330,277,48,'#182344',700)
    label('Try Dock to switch apps or Spotlight to search.',330,337,28)
    label('Open Notes and use Keyboard to type.',330,382,28)
    label(current===0?(note.slice(-34)||'Your practice text appears here.'):'This desktop runs entirely on your device.',330,480,26,'#3652dc')
    rect(427,744,426,55,16,'#ffffffac')
    apps.forEach((a,i)=>{
      rect(447+i*58,749,40,40,10,colors[i]);label(icons[i],454+i*58,778,22,'white',600)
      if(i===current)rect(464+i*58,791,6,6,3,'#182344')
    })
    if(search){
      rect(260,115,760,115+matches().length*54,19,'white')
      label(query.slice(-24)||'Search demo apps',296,180,39,'#3652dc')
      if(!matches().length)label('No matches',296,214,18)
      matches().forEach((a,i)=>{
        if(i===selection)rect(280,215+i*54,720,51,10,'#e4e9f7')
        label(a,304,250+i*54,26)
      })
    }
  }
  function show(i){if(i>=0)current=i;search=false;query='';selection=0;draw()}
  function pointer(x,y,mask){
    if(model.viewOnly||mask!==1)return
    if(y>=744&&x>438&&x<843)return show(Math.floor((x-438)/58))
    if(search){
      const row=Math.floor((y-215)/54)
      show(x>280&&x<1000?apps.indexOf(matches()[row]):-1)
    }
  }
  const model={
    pointer,viewOnly:false,
    sendKey(code,unused,down=true){
      if(model.viewOnly)return
      if(code===0xffeb){command=down;return}
      if(!down)return
      if(command){
        if(code===32){search=!search;query='';selection=0}
        if(code===65289)show((current+1)%apps.length)
      }else if(code===65307)show(-1)
      else if(search&&code===65293)show(apps.indexOf(matches()[selection]))
      else if(search&&(code===65362||code===65364))selection=Math.max(0,Math.min(matches().length-1,selection+(code===65364?1:-1)))
      else if(code===65288||code>=32&&code<=255){
        const edit=t=>code===65288?t.slice(0,-1):(t+String.fromCodePoint(code)).slice(-256)
        if(search){query=edit(query);selection=0}
        else if(current===0)note=edit(note)
      }
      draw()
    },
    focus:()=>canvas.focus({preventScroll:true}),
    disconnect(){wallpaper.onload=null;obs.disconnect();canvas.remove()}
  }
  const obs=new ResizeObserver(()=>{
    const scale=Math.min(display.clientWidth/canvas.width,display.clientHeight/canvas.height)
    canvas.style.width=canvas.width*scale+'px';canvas.style.height=canvas.height*scale+'px'
  })
  obs.observe(display)
  canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect()
    pointer((e.clientX-r.left)*1280/r.width,(e.clientY-r.top)*800/r.height,1)
  }
  canvas.onkeydown=e=>{
    if(e.metaKey||e.ctrlKey)return
    const code=({Enter:65293,Escape:65307,Backspace:65288,ArrowDown:65364,ArrowUp:65362})[e.key]
    if(code||e.key.length===1){e.preventDefault();model.sendKey(code||e.key.codePointAt(0))}
  }
  wallpaper.onload=draw;wallpaper.src='harbor.svg';draw()
  return model
}
