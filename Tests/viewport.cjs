// Browser-level multitouch sequences and geometry checks. No desktop connection.
const assert=require('node:assert/strict')
const {webkit}=require('playwright')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')

async function gestures(page,selector,steps){
  await page.evaluate(({selector,steps})=>{
    const c=document.querySelector(selector)
    const box=document.getElementById('stage').getBoundingClientRect()
    for(const [type,...points] of steps){
      const touches=points.map(([x,y],identifier)=>({identifier,clientX:box.left+box.width/2+x,clientY:box.top+box.height/2+y}))
      const e=new Event('touch'+type,{bubbles:true,cancelable:true})
      Object.defineProperty(e,'touches',{value:touches})
      if(c.dispatchEvent(e))throw new Error('Touch escaped the local viewer')
    }
  },{selector,steps})
}
const pinch=[['start',[-40,0]],['start',[-40,0],[40,0]],['move',[-80,0],[80,0]],['end',[-80,0]],['end']]
const pan=[['start',[0,0]],['move',[60,0]],['end']]
async function test(){
  const browser=await webkit.launch()
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(15000)
    await page.addInitScript(()=>{
      window.sizes=[]
      window.webkit={messageHandlers:{harbor:{postMessage(m){
        if(m.type!=='fullscreen')throw new Error('Demo attempted a connection')
        window.sizes.push(m.enabled)
      }}}}
    })
    await page.goto(pathToFileURL(resolve(__dirname,'../Web/index.html')).href)
    await page.tap('#demo')
    const box=async selector=>page.locator(selector).boundingBox()
    const wait=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))))
    for(const [width,height] of [[390,844],[844,390],[834,1194],[1194,834],[1366,1024],[507,1010],[320,700]]){
      await page.setViewportSize({width,height})
      await page.tap('#fit')
      await wait()
      const stage=await box('#stage'),fit=await box('.demoCanvas')
      assert.ok(fit.width<=stage.width+1&&fit.height<=stage.height+1)
      assert.ok(await page.evaluate(()=>document.querySelector('.bar').scrollWidth<=innerWidth),'Overflow at '+width)
      if(width>=760){
        await page.tap('#pixels');await wait()
        assert.ok(Math.abs((await box('.demoCanvas')).width-1280)<2)
        await page.tap('#fit');await wait()
      }
      await gestures(page,'.demoCanvas',pinch);await wait()
      const zoom=await box('.demoCanvas')
      assert.ok(Math.abs(zoom.width/fit.width-2)<.02)
      await gestures(page,'.demoCanvas',pan);await wait()
      assert.ok((await box('.demoCanvas')).x>zoom.x+50)
      await page.tap('#zoomOut');await wait()
      assert.ok((await box('.demoCanvas')).width<zoom.width)
      await page.tap('#fit');await page.tap('#expand');await wait()
      const filled=await box('.demoCanvas')
      assert.ok(filled.width>=width-1&&filled.height>=height-1,'Full coverage at '+width)
      assert.ok(!await page.isVisible('.primary')&&await page.isVisible('#restore'))
      if(width===1194){
        const handle=await box('#restore')
        await page.mouse.move(handle.x+20,handle.y+20)
        await page.mouse.down()
        await page.mouse.move(80,height-80,{steps:4})
        await page.mouse.up()
        assert.ok((await box('#restore')).x<width/2)
      }
      await page.tap('#quickFit');await wait()
      const whole=await box('.demoCanvas')
      assert.ok(whole.width<=width+1&&whole.height<=height+1)
      await page.tap('#restore')
      await page.tap('#track')
      await gestures(page,'#pad',pinch);await wait()
      assert.ok(Math.abs((await box('.demoCanvas')).width/fit.width-2)<.02)
      await page.tap('#track')
      await page.tap('#fit')
      if(process.env.HARBOR_SCREENSHOTS&&[390,1194,844,834].includes(width)){
        await page.waitForSelector('#hud',{state:'hidden'})
        await page.screenshot({path:resolve(process.env.HARBOR_SCREENSHOTS,'fit-'+width+'.png')})
      }
      console.log('PASS',width,height,'Fit, 1:1 when available, pinch, pan, controls, full screen and trackpad')
    }
    assert.deepEqual(await page.evaluate(()=>window.sizes),Array(7).fill([true,false]).flat())
    await page.tap('#disconnect')
    await page.tap('#demo')
    await page.tap('#expand')
    await page.tap('#restore')
    await page.tap('#disconnect')
    assert.ok(await page.isVisible('#login'))
    assert.equal(await page.locator('#display canvas').count(),0)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
module.exports={gestures,pinch,pan}
if(require.main===module)test().catch(e=>{console.error(e);process.exitCode=1})
