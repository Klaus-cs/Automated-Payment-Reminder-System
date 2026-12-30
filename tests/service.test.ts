import {afterEach,describe,it,expect} from 'vitest'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {AppService} from '../src/core/service'
import {bj,day,week} from '../src/core/model'
let dirs:string[]=[],apps:AppService[]=[]
afterEach(()=>{for(const app of apps)app.close();apps=[]})
describe('MVP local service',()=>{
 it('prepares and approves a demo batch without sending real messages',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d)
  const app=new AppService(join(d,'state.sqlite'));apps.push(app)
  const later=Date.now()+60*60*1000, date=day(later), time=bj(later).slice(11,16)
  await app.execute({op:'plan',value:{time,days:[week(date)],exceptions:{},paused:false}})
  await app.execute({op:'prepare'})
  const prepared=app.view().batch
  expect(prepared?.status).toBe('待审核')
  expect(prepared?.lines.length).toBeGreaterThan(0)
  expect(prepared?.draft?.source).toBe('ai')
  expect(prepared?.draft?.body).not.toContain('华北区域')
  await app.execute({op:'enabled',value:true})
  await app.execute({op:'edit-draft',key:prepared!.key,title:'请关注今日拍摄进度',body:'请各区域负责人及时跟进待催拍点位。'})
  expect(app.view().batch?.draft?.source).toBe('manual')
  expect(app.view().batch?.draft?.body).toBe('请各区域负责人及时跟进待催拍点位。')
  await app.execute({op:'decide',key:prepared!.key,action:'approve'})
  await expect(app.execute({op:'edit-draft',key:prepared!.key,title:'不能再改',body:'批次已审核'})).rejects.toThrow('批次已审核')
  await app.execute({op:'dispatch',key:prepared!.key,force:true})
  const done=app.view().batch
  expect(done?.status).toBe('已结束')
  expect(done?.lines.every((x:any)=>String(x.result).startsWith('已受理'))).toBe(true)
 })
 it('revokes an account before an approved batch can send',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d)
  const app=new AppService(join(d,'state.sqlite'))
  const later=Date.now()+60*60*1000,date=day(later),time=bj(later).slice(11,16)
  await app.execute({op:'plan',value:{time,days:[week(date)],exceptions:{},paused:false}})
  await app.execute({op:'prepare'});const b=app.view().batch!
  const first=b.lines[0].id;await app.execute({op:'stop',id:first,reason:'测试停用'})
  await app.execute({op:'enabled',value:true})
  await app.execute({op:'decide',key:b.key,action:'approve'})
  await app.execute({op:'dispatch',key:b.key,force:true})
  const item=app.view().batch!.lines.find((x:any)=>x.id===first)
  expect(item?.result).toContain('授权已变化')
 })
 it('prevents duplicate approval and pauses before sending',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d);const app=new AppService(join(d,'state.sqlite'));apps.push(app)
  const later=Date.now()+60*60*1000,date=day(later),time=bj(later).slice(11,16)
  await app.execute({op:'plan',value:{time,days:[week(date)],exceptions:{},paused:false}});await app.execute({op:'prepare'});const b=app.view().batch!
  await app.execute({op:'enabled',value:true});await app.execute({op:'decide',key:b.key,action:'approve'});const approved=app.view().batch?.approved
  await app.execute({op:'decide',key:b.key,action:'approve'});expect(app.view().batch?.approved).toBe(approved)
  await app.execute({op:'enabled',value:false});await app.execute({op:'dispatch',key:b.key,force:true});expect(app.view().batch?.status).toBe('已批准')
 })
 it('skips a region completed after approval',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d);const app=new AppService(join(d,'state.sqlite'));apps.push(app)
  const later=Date.now()+60*60*1000,date=day(later),time=bj(later).slice(11,16)
  await app.execute({op:'plan',value:{time,days:[week(date)],exceptions:{},paused:false}});await app.execute({op:'prepare'});const b=app.view().batch!
  await app.execute({op:'enabled',value:true});await app.execute({op:'decide',key:b.key,action:'approve'});for(const p of (app as any).snapshot.points.filter((x:any)=>x.area===b.lines[0].region))p.status='uploaded'
  await app.execute({op:'dispatch',key:b.key,force:true});expect(app.view().batch?.lines.find(x=>x.id===b.lines[0].id)?.result).toContain('已完成')
 })
 it('edits are sanitized to a generic reminder',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d);const app=new AppService(join(d,'state.sqlite'));apps.push(app)
  const later=Date.now()+60*60*1000,date=day(later),time=bj(later).slice(11,16)
  await app.execute({op:'plan',value:{time,days:[week(date)],exceptions:{},paused:false}});await app.execute({op:'prepare'});const b=app.view().batch!
  await expect(app.execute({op:'edit-draft',key:b.key,title:'华北区域提醒',body:'华北区域有 10 个点位'})).rejects.toThrow('文案不能包含区域名称');await app.execute({op:'enabled',value:true});await app.execute({op:'decide',key:b.key,action:'approve'});await app.execute({op:'dispatch',key:b.key,force:true});expect(app.view().batch?.draft?.body).toContain('本人负责区域')
 })
 it('does not fall back to demo data in live mode',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d);const app=new AppService(join(d,'state.sqlite'),{mode:'live',appId:'',appSecret:''});apps.push(app)
  expect(app.view().demo).toBe(false);expect(app.view().connected).toBe(false);expect(app.view().ok).toBe(false)
  expect(app.view().areas).toHaveLength(0);expect(app.view().summary.all).toBe(0)
  await expect(app.execute({op:'sync'})).rejects.toThrow('真实模式未配置 SOURCE_URL')
 })
 it('does not retry a failed send automatically',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d);const app=new AppService(join(d,'state.sqlite'));apps.push(app);let calls=0;(app as any).feishu.send=async()=>{calls++;throw Error('模拟未知结果')}
  const later=Date.now()+60*60*1000,date=day(later),time=bj(later).slice(11,16)
  await app.execute({op:'plan',value:{time,days:[week(date)],exceptions:{},paused:false}});await app.execute({op:'prepare'});const b=app.view().batch!;await app.execute({op:'enabled',value:true});await app.execute({op:'decide',key:b.key,action:'approve'});await app.execute({op:'dispatch',key:b.key,force:true});const first=calls;await expect(app.execute({op:'dispatch',key:b.key,force:true})).rejects.toThrow('批次尚未审核通过');expect(first).toBeGreaterThan(0);expect(calls).toBe(first)
 })
 it('sends one generic group reminder before private notices',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d);const app=new AppService(join(d,'state.sqlite'),{mode:'demo',appId:'',appSecret:'',groupChatId:'oc_demo'});apps.push(app)
  let groupCalls=0;let peopleCount=0
  ;(app as any).feishu.sendGroupNotice=async(group:string,people:{id:string;name:string}[],uuid:string)=>{groupCalls++;expect(group).toBe('oc_demo');peopleCount=people.length;expect(uuid).toContain('-01');return 'group-message-1'}
  const later=Date.now()+60*60*1000,date=day(later),time=bj(later).slice(11,16)
  await app.execute({op:'plan',value:{time,days:[week(date)],exceptions:{},paused:false}});await app.execute({op:'prepare'});const b=app.view().batch!
  await app.execute({op:'enabled',value:true});await app.execute({op:'decide',key:b.key,action:'approve'});await app.execute({op:'dispatch',key:b.key,force:true})
  expect(groupCalls).toBe(1);expect(peopleCount).toBeGreaterThan(0);expect(app.view().batch?.groupResult).toContain('group-message-1');expect(app.view().batch?.lines.every(x=>x.result?.startsWith('已受理'))).toBe(true)
 })
 it('blocks private notices when the group reminder fails',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d);const app=new AppService(join(d,'state.sqlite'),{mode:'demo',appId:'',appSecret:'',groupChatId:'oc_demo'});apps.push(app)
  let privateCalls=0;(app as any).feishu.sendGroupNotice=async()=>{throw Error('群聊不可达')};(app as any).feishu.send=async()=>{privateCalls++;return 'private-message'}
  const later=Date.now()+60*60*1000,date=day(later),time=bj(later).slice(11,16)
  await app.execute({op:'plan',value:{time,days:[week(date)],exceptions:{},paused:false}});await app.execute({op:'prepare'});const b=app.view().batch!
  await app.execute({op:'enabled',value:true});await app.execute({op:'decide',key:b.key,action:'approve'});await app.execute({op:'dispatch',key:b.key,force:true})
  expect(privateCalls).toBe(0);expect(app.view().batch?.groupResult).toContain('群聊不可达');expect(app.view().batch?.status).toBe('群聊失败')
 })
 it('requires a group chat in live delivery mode',async()=>{
  const d=mkdtempSync(join(tmpdir(),'photodesk-'));dirs.push(d);const app=new AppService(join(d,'state.sqlite'));apps.push(app)
  ;(app as any).feishu.mode='live';(app as any).feishu.send=async()=>{throw Error('不应发送私聊')}
  const later=Date.now()+60*60*1000,date=day(later),time=bj(later).slice(11,16)
  await app.execute({op:'plan',value:{time,days:[week(date)],exceptions:{},paused:false}});await app.execute({op:'prepare'});const b=app.view().batch!
  await app.execute({op:'enabled',value:true});await app.execute({op:'decide',key:b.key,action:'approve'});await app.execute({op:'dispatch',key:b.key,force:true})
  expect(app.view().batch?.status).toBe('群聊失败');expect(app.view().batch?.groupResult).toContain('未配置负责人群聊 ID')
 })
})
