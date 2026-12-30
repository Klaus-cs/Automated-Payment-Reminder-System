import {describe,it,expect} from 'vitest'
import {initialPlan,slot,upcoming,fresh,totals,authorization} from '../src/core/model'
import {demo,normalize} from '../src/core/source'
describe('schedule and business rules',()=>{
 const t=Date.parse('2026-12-29T09:00:00+08:00')
 it('keeps one slot per day and a 15 minute preparation window',()=>{const p=initialPlan(),x=slot(p,'2026-12-29');expect(x?.send).toBe(Date.parse('2026-12-29T10:15:00+08:00'));expect(x?.prep).toBe(Date.parse('2026-12-29T10:00:00+08:00'));expect(upcoming(p,t,3)).toHaveLength(3)})
 it('does not accept stale source after four hours',()=>{const s=demo(t);expect(fresh(s,t)).toBe(true);expect(fresh({...s,source:t-4*60*60000-1},t)).toBe(false)})
 it('calculates待催拍 as断档 plus待补拍',()=>{expect(totals([{id:'a',name:'x',area:'r',store:'s',shop:'店',status:'dropped'},{id:'b',name:'y',area:'r',store:'s',shop:'店',status:'missing'},{id:'c',name:'z',area:'r',store:'t',shop:'店2',status:'uploaded'}])).toMatchObject({drop:1,miss:1,todo:2,done:1,all:3,stores:2})})
 it('requires an enabled non-expired grant',()=>{const g={id:'ou_abc',name:'张三',area:'华北区域',enabled:true,expires:t+1,version:1};expect(authorization(g,t)).toBe('已授权');expect(authorization({...g,enabled:false},t)).toBe('已停用');expect(authorization({...g,expires:t-1},t)).toBe('已过期')})
 it('normalizes the approved read-only source contract',()=>{const s=normalize({month:'2026-12',source_updated_at:'2026-12-29T08:00:00+08:00',points:[{area_id:'r1',area_name:'华北区域',store_id:'s1',store_name:'示例店',point_id:'p1',point_name:'主入口',status:'missing'}]},t);expect(s.areas).toEqual([{id:'r1',name:'华北区域'}]);expect(s.points[0]).toMatchObject({area:'r1',store:'s1',status:'missing'})})
 it('rejects duplicate source points and mapping conflicts',()=>{const base={month:'2026-12',source_updated_at:'2026-12-29T08:00:00+08:00',points:[{area_id:'r1',area_name:'华北区域',store_id:'s1',store_name:'示例店',point_id:'p1',point_name:'主入口',status:'missing' as const}]};expect(()=>normalize({...base,points:[...base.points,...base.points]},t)).toThrow();expect(()=>normalize({...base,points:[...base.points,{...base.points[0],point_id:'p2',store_name:'另一家店'}]},t)).toThrow()})
})
