import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {join,extname} from 'node:path'
const root=join(process.cwd(),'dist/ui')
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'}
const server=createServer(async(req,res)=>{try{const f=join(root,req.url==='/'?'index.html':req.url);res.setHeader('Content-Type',mime[extname(f)]||'application/octet-stream');res.end(await readFile(f))}catch{res.statusCode=404;res.end()}})
await new Promise(r=>server.listen(4174,r))
import {strict as assert} from 'node:assert'
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
try{
 const page=await browser.newPage({viewport:{width:1200,height:800}});page.on('pageerror',e=>console.error('PAGE',e.message));page.on('console',m=>console.error('CONSOLE',m.text()))
 const state={connected:false,demo:true,ok:true,error:'演示数据',source:Date.now(),synced:Date.now(),summary:{todo:3,rate:'66.7%',done:6,all:9,stores:4},areas:[{id:'r0',name:'华北区域',todo:3,rate:'66.7%'}],grants:[{id:'ou_demo01',name:'张三',area:'华北区域',enabled:true,expires:Date.now()+1e7,version:1}],logs:[],plan:{time:'10:15',days:[1,2,3,4,5,6,0],exceptions:{},paused:false},enabled:false,batch:{key:'2026-12-29-01',status:'待审核',draft:{title:'拍摄提醒 · 请及时跟进',body:'请各区域负责人及时跟进待催拍点位。',source:'ai',updated:Date.now()},lines:[]}}
 await page.addInitScript(s=>{window.photodesk={state:async()=>s,command:async()=>({view:s}),open:async()=>{}}},state)
 await page.goto('http://127.0.0.1:4174/')
 await page.waitForTimeout(1000);console.log('BODY',await page.locator('body').innerText());await page.locator('h1').waitFor({timeout:5000})
 if((await page.locator('body').innerText()).includes('配置飞书催拍工作台')){
  assert(await page.locator('input[placeholder="cli_xxx"]').count()===1)
  assert((await page.locator('body').innerText()).includes('打开飞书开发者平台'))
  await page.locator('button', {hasText:'今日概况'}).click()
 }
 assert((await page.locator('body').innerText()).includes('拍摄进度与催拍状态'))
 assert((await page.locator('body').innerText()).includes('AI 生成提醒文案'))
 assert(await page.locator('textarea').inputValue()==='请各区域负责人及时跟进待催拍点位。')
 await page.locator('button', {hasText:'安全风控看台'}).click()
 assert((await page.locator('body').innerText()).includes('只有已确认的飞书 Open ID'))
 assert((await page.locator('body').innerText()).includes('飞书授权登录'))
 assert(await page.locator('input[placeholder*="Open ID"]').count()===1)
 await page.locator('input[placeholder*="Open ID"]').fill('ou_demo02')
 await page.locator('input[placeholder="负责人姓名"]').fill('李四')
 await page.locator('input[placeholder*="所属区域"]').fill('江苏区域')
 await page.setViewportSize({width:390,height:800})
 assert((await page.evaluate(()=>document.documentElement.scrollWidth))<=390)
 console.log('ui smoke PASS')
}finally{await browser.close();server.close()}
