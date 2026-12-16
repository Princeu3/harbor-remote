// The native transport is a recording stub. No test contacts a real Mac.
const assert=require('node:assert/strict')
const {resolve}=require('node:path')
const {pathToFileURL}=require('node:url')
const {webkit}=require('playwright')
const pageURL=pathToFileURL(resolve(__dirname,'../Web/index.html')).href

async function check(){
 const browser=await webkit.launch()
 try {
   const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2})
   page.setDefaultTimeout(15000)
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.addInitScript(()=>{
     window.sent=[]
     window.webkit={messageHandlers:{harbor:{postMessage(msg){
       window.sent.push(msg)
       if(msg.type==='save')window.harborProfiles([msg])
       if(msg.type==='forget')window.harborProfiles([])
     }}}}
   })
   await page.goto(pageURL)
   const shot=async name=>{
     if(process.env.HARBOR_SCREENSHOTS)await page.screenshot({path:resolve(process.env.HARBOR_SCREENSHOTS,name+'.png')})
   }
   await page.waitForSelector('#connect:enabled')
   await shot('welcome')
   for(const field of ['host','username','password'])assert.equal(await page.inputValue('#'+field),'')
   await page.fill('#username','fixture')
   await page.fill('#password','local-test-only')
   for(const host of ['127.0.0.1','100.63.255.255','100.128.0.1','100.100.3.999','100.70.05.2','example.com']){
     await page.fill('#host',host)
     await page.tap('#connect')
     assert.ok(await page.isVisible('#error'))
   }
   assert.deepEqual(await page.evaluate(()=>window.sent),[])
   await page.tap('#saved')
   await page.fill('#addressBook','100.64.0.5')
   await page.fill('#label','Work Mac')
   await page.tap('#store button')
   assert.equal(await page.inputValue('#host'),'100.64.0.5')
   assert.equal(await page.inputValue('#password'),'')
   await page.tap('#saved')
   await page.tap('#list button:last-child')
   assert.equal(await page.locator('#list button').count(),0)
   await page.tap('#closeLibrary')
   const messages=await page.evaluate(()=>window.sent)
   assert.ok(!JSON.stringify(messages).includes('local-test-only'))
   assert.deepEqual(messages.map(m=>m.type),['library','save','library','forget'])
   await page.tap('#demo')
   await page.waitForSelector('.demoCanvas')
   await page.tap('#dock')
   await page.waitForTimeout(300)
   await shot('dock')
   await page.tap('#closeDock')
   await page.tap('#search')
   await page.keyboard.insertText('Mail')
   await page.keyboard.press('Enter')
   await page.tap('#keyboard')
   await page.tap('#track')
   await page.tap('#pad')
   await page.tap('#track')
   await page.setViewportSize({width:844,height:390})
   await page.waitForTimeout(250)
   await shot('practice')
   assert.equal(await page.evaluate(()=>window.sent.length),messages.length)
   await page.tap('#disconnect')
   assert.ok(await page.isVisible('#login'))
   assert.deepEqual(errors,[])
   console.log('PASS fresh setup, blocked addresses, profile lifecycle, offline practice, rotation and exit')
 }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
