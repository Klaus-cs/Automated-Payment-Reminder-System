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
  await app.execute({op:'decide',key:prepared!.key,action:'approve'})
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
  await app.execute({op:'decide',key:b.key,action:'approve'})
  await app.execute({op:'dispatch',key:b.key,force:true})
  const item=app.view().batch!.lines.find((x:any)=>x.id===first)
  expect(item?.result).toContain('授权已变化')
 })
})
