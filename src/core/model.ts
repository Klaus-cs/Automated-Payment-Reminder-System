import {z} from 'zod'
export const DAY=86400000, MIN=60000
export const bj=(t:number)=>new Date(t+8*60*MIN).toISOString().slice(0,16).replace('T',' ')
export const day=(t:number)=>bj(t).slice(0,10)
export const at=(d:string,t='00:00')=>Date.parse(d+'T'+t+':00+08:00')
export const week=(d:string)=>new Date(at(d)+8*60*MIN).getUTCDay()
export const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const scheduleSchema=z.object({time:clock,days:z.array(z.int().min(0).max(6)).max(7),exceptions:z.record(z.iso.date(),clock.nullable()),paused:z.boolean()})
export type Plan=z.infer<typeof scheduleSchema>
export const initialPlan=():Plan=>({time:'10:15',days:[1,2,3,4,5,6,0],exceptions:{},paused:false})
export function slot(p:Plan,d:string){
 const t=Object.hasOwn(p.exceptions,d)?p.exceptions[d]:p.days.includes(week(d))?p.time:null
 if(!t||p.paused)return
 const send=at(d,t)
 return {date:d,send,prep:Math.max(at(d),send-15*MIN),end:Math.min(at(d)+DAY,send+30*MIN)}
}
export function upcoming(plan:Plan,now:number,n=5){
 const dates=Object.keys(plan.exceptions).sort()
 const out:NonNullable<ReturnType<typeof slot>>[]=[]
 if(plan.paused)return out as NonNullable<ReturnType<typeof slot>>[]
 for(let i=0;i<(plan.days.length?(dates.length+n+1)*7:dates.length)&&out.length<n;i++){
  const s=slot(plan,plan.days.length?day(now+i*DAY):dates[i])
  if(s&&s.send>now)out.push(s)
 }
 return out
}
export const label={uploaded:'已完成',dropped:'本月断档',missing:'待补拍',long_missing:'长期断档'}
export type Status=keyof typeof label
export type Point={id:string,name:string,area:string,store:string,shop:string,status:Status}
export type Region={id:string,name:string}
export type Snapshot={month:string,source:number,synced:number,areas:Region[],points:Point[]}
export function fresh(s:Snapshot|undefined,t:number){return !!s&&s.month===day(t).slice(0,7)&&s.source<=t&&t-s.source<=4*60*MIN}
export function totals(points:Point[]){
 const count=(s:Status)=>points.filter(x=>x.status===s).length
 const done=count('uploaded'),drop=count('dropped'),miss=count('missing'),long=count('long_missing')
 const todo=drop+miss,all=done+todo
 return {done,drop,miss,long,todo,all,rate:all?Math.round(1000*done/all)/10+'%':'—',stores:new Set(points.map(x=>x.store)).size}
}
export const needs=(p:Point)=>p.status==='missing'||p.status==='dropped'
export const openId=z.string().regex(/^ou_[A-Za-z0-9_-]{3,100}$/)
export const chatId=z.string().trim().regex(/^oc_[A-Za-z0-9_-]{3,200}$/)
export const binding=z.object({id:openId,name:z.string().trim().min(1).max(40),area:z.string().min(1).max(120),duration:z.union([z.literal(7),z.literal(30),z.literal(90)]),replace:z.string().optional()})
export type Grant={id:string,name:string,area:string,enabled:boolean,expires:number,version:number,tenant?:string,app?:string}
export const authorization=(g:Grant,now:number)=>!g.enabled?'已停用':g.expires<=now?'已过期':'已授权'
export type Line={id:string,name:string,area:string,region:string,version:number,points:Point[],result?:string}
export type Draft={title:string,body:string,source:'ai'|'manual',updated:number}
export type Batch={key:string,date:string,send:number,end:number,created:number,source:number,approved?:number,draft?:Draft,lines:Line[],groupResult?:string,status:'提示中'|'待审核'|'已批准'|'已取消'|'已驳回'|'已结束'|'已过期'|'需重审'|'提示未确认'|'群聊失败'|'无需催拍'}
export type Audit={time:number,kind:string,detail:string}
export type Page='overview'|'pending'|'stores'
export type Card={title:string,lines:string[],buttons:{name:string,token:string}[]}
export type State={grants:Grant[],candidates:string[],plan:Plan,snapshot?:Snapshot,batch?:Batch,history:Batch[],error:string,enabled:boolean,revision:number,groupChatId:string}
export type View=Omit<State,'snapshot'> & {demo:boolean,connected:boolean,now:number,source:number,synced:number,areas:(Region&ReturnType<typeof totals>)[],logs:Audit[],summary:ReturnType<typeof totals>,today:number,ok:boolean}
export const command=z.discriminatedUnion('op',[
 z.object({op:z.literal('plan'),value:scheduleSchema}),
 z.object({op:z.literal('bind'),value:binding}),
 z.object({op:z.literal('stop'),id:openId,reason:z.string().trim().min(1).max(120)}),
 z.object({op:z.literal('enabled'),value:z.boolean()}),
 z.object({op:z.literal('group'),value:z.union([z.literal(''),chatId])}),
 z.object({op:z.literal('decide'),key:z.string(),action:z.enum(['approve','reject','cancel'])}),
 z.object({op:z.literal('edit-draft'),key:z.string(),title:z.string().trim().min(1).max(80),body:z.string().trim().min(1).max(1000)}),
 z.object({op:z.literal('preview'),id:openId,token:z.string().optional()}),
 z.object({op:z.enum(['view','sync','prepare','simulate'])}),
 z.object({op:z.literal('dispatch'),key:z.string(),force:z.boolean().optional()})
])
export type Command=z.infer<typeof command>
export type Reply={view:View,card?:Card}
export type Identity={app:string,tenant:string,person:string}
export type Channel={ready:()=>boolean,notify:(group:boolean,id:string,uuid:string)=>Promise<string>,reply:(person:string,card:Card)=>Promise<string>}
