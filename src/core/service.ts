import {randomUUID} from 'node:crypto'
import {Store} from './db'
import {authorization,command,day,fresh,initialPlan,slot,totals,type Card,type Command,type Draft,type Grant,type Identity,type Reply,type Snapshot,type State} from './model'
import {demo,readSource} from './source'
import {Feishu,type FeishuConfig} from './feishu'
export class AppService {
 readonly store:Store
 private snapshot:Snapshot
 private feishu:Feishu
 private lastSync=0
 private timer?:NodeJS.Timeout
 private tickBusy=false
 constructor(file:string,config:FeishuConfig={mode:'demo',appId:'',appSecret:''}){
  this.store=new Store(file);const state=this.store.state();this.snapshot=state.snapshot??demo(Date.now());this.lastSync=this.snapshot.synced
  if(!state.snapshot)this.store.saveSnapshot(this.snapshot)
  if(!state.grants.length&&config.mode==='demo'){
   for(const [id,name,area] of [['ou_demo01','张三','华北区域'],['ou_demo02','李四','江苏区域'],['ou_demo03','王五','粤东区域'],['ou_demo04','赵六','浙江区域']])this.store.addGrant({id,name,area,enabled:true,expires:Date.now()+30*86400000,version:1})
  }
  this.feishu=new Feishu(config,(i,t)=>this.message(i,t),(i,v)=>this.card(i,v));this.feishu.start()
  this.timer=setInterval(()=>void this.tick(),30_000);this.timer.unref?.();void this.tick()
 }
 close(){if(this.timer)clearInterval(this.timer);this.store.close()}
 state():State{return {...this.store.state(),snapshot:this.snapshot}}
 async sync(url?:string,auth?:string){const endpoint=url??process.env.SOURCE_URL;if(!endpoint){this.snapshot=demo(Date.now());this.store.saveSnapshot(this.snapshot);this.store.setError('演示数据 · 未连接真实数据源');return this.snapshot}const s=await readSource(endpoint,auth??process.env.SOURCE_AUTH);this.snapshot=s;this.lastSync=s.synced;this.store.saveSnapshot(s);this.store.setError('');return s}
 async execute(raw:unknown):Promise<Reply>{const c=command.parse(raw);const state=this.store.state();let card:Card|undefined
  switch(c.op){
   case 'view':case 'simulate':card=this.overview(c.op==='simulate'?undefined:undefined);break
   case 'sync': await this.sync();break
   case 'plan':this.store.setPlan(c.value);break
   case 'enabled':this.store.setEnabled(c.value);break
   case 'bind':{const now=Date.now(),g:Grant={id:c.value.id,name:c.value.name,area:c.value.area,enabled:true,expires:now+c.value.duration*86400000,version:1,app:process.env.FEISHU_APP_ID??''};this.store.addGrant(g);break}
   case 'stop':this.store.stopGrant(c.id,c.reason);break
   case 'prepare':await this.prepare();break
   case 'decide':await this.decide(c.key,c.action);break
   case 'edit-draft':await this.editDraft(c.key,c.title,c.body);break
   case 'dispatch':await this.dispatch(c.key,Boolean(c.force));break
   case 'preview':{const g=state.grants.find(x=>x.id===c.id);card=g?this.overview(g):this.denied();break}
  }
  return {view:this.view(),card}
 }
 view(){const s=this.store.state(),areas=this.snapshot.areas.map(a=>({...a,...totals(this.snapshot.points.filter(p=>p.area===a.id))}));const summary=totals(this.snapshot.points);return {grants:s.grants,candidates:[],plan:s.plan,snapshot:undefined,batch:s.batch,history:s.history,error:s.error,enabled:s.enabled,revision:s.revision,demo:!this.feishu.isReady()||this.feishu.mode==='demo',connected:this.feishu.isReady(),now:Date.now(),source:this.snapshot.source,synced:this.snapshot.synced,areas,logs:this.store.logs(),summary,today:Date.now(),ok:fresh(this.snapshot,Date.now())}}
 private overview(g?:Grant):Card{const p=g?this.snapshot.points.filter(x=>x.area===this.snapshot.areas.find(a=>a.name===g.area)?.id):this.snapshot.points;const t=totals(p);return {title:g?g.area:'全国演示概览',lines:[`完成率 ${t.rate} · 已完成 ${t.done}/${t.all} · 待催拍 ${t.todo}`,`数据截至 ${new Date(this.snapshot.source).toLocaleString('zh-CN')}`],buttons:[{name:'待催拍明细',token:'pending'},{name:'刷新',token:'refresh'}]}}
 private denied():Card{return {title:'暂无查看权限',lines:['请联系催拍负责人确认授权'],buttons:[]}}
 private generateDraft(lines:{area:string;points:Snapshot['points']}[]):Draft{
  const pointCount=lines.reduce((n,x)=>n+x.points.length,0),areas=lines.map(x=>x.area).join('、')
  return {title:'拍摄提醒 · 请及时跟进',body:`各位负责人，请及时完成所属区域的待催拍点位。当前涉及 ${lines.length} 个区域、${pointCount} 个点位（${areas}）。请优先跟进本月断档和待补拍，完成后及时更新拍摄结果。数据截至 ${new Date(this.snapshot.source).toLocaleString('zh-CN')}。`,source:'ai',updated:Date.now()}
 }
 private async message(id:Identity,text:string){const g=this.store.state().grants.find(x=>x.id===id.person);if(!g||authorization(g,Date.now())!=='已授权'||g.app&&g.app!==id.app||g.tenant&&g.tenant!==id.tenant){this.store.audit('deny',id.person+' · 企业、应用或身份未授权');if(this.feishu.mode==='live')return;return this.feishu.sendText(id.person,'暂无查看权限',randomUUID())}await this.feishu.send(id.person,this.overview(g),randomUUID())}
 private async card(id:Identity,value:Record<string,unknown>){const g=this.store.state().grants.find(x=>x.id===id.person);if(!g||authorization(g,Date.now())!=='已授权')return this.denied();return this.overview(g)}
 private async prepare(){
  const state=this.store.state(),p=state.plan,s=slot(p,day(Date.now()))
  if(!s){this.store.audit('batch','今日没有有效排期');return}
  const existing=state.batch
  if(existing?.date===s.date&&['待审核','已批准','已结束','无需催拍'].includes(existing.status)){this.store.audit('batch','今日批次已存在，跳过重复生成');return}
  if(!fresh(this.snapshot,Date.now())){this.store.audit('batch','数据超过 4 小时，暂停生成');return}
  const lines=state.grants.filter(g=>authorization(g,Date.now())==='已授权').map(g=>{
   const areaId=this.snapshot.areas.find(a=>a.name===g.area)?.id
   const points=this.snapshot.points.filter(x=>x.area===areaId&&x.status!=='uploaded'&&x.status!=='long_missing')
   return {id:g.id,name:g.name,area:g.area,region:areaId??'',version:g.version,points}
  }).filter(x=>x.points.length)
  const batch={key:day(Date.now())+'-01',date:day(Date.now()),send:s.send,end:s.end,created:Date.now(),source:this.snapshot.source,draft:lines.length?this.generateDraft(lines):undefined,status:lines.length?'待审核':'无需催拍',lines}
  this.store.saveBatch(batch);this.store.audit('batch',lines.length?'已生成 '+lines.length+' 位负责人待审核批次':'没有需要催拍的负责人')
 }
 private async editDraft(key:string,title:string,body:string){
  const b=this.store.state().batch;if(!b||b.key!==key)throw Error('找不到待审核批次')
  if(b.status!=='待审核')throw Error('批次已审核，不能修改文案')
  b.draft={title,body,source:'manual',updated:Date.now()};this.store.saveBatch(b);this.store.audit('batch',key+' · 已修改审核文案')
 }
 private async decide(key:string,action:string){
  const b=this.store.state().batch;if(!b||b.key!==key)throw Error('找不到待审核批次')
  if(action==='reject'||action==='cancel'){b.status=action==='reject'?'已驳回':'已取消';this.store.saveBatch(b);this.store.audit('batch',key+' · '+b.status);return}
  if(action!=='approve')return
  if(!fresh(this.snapshot,Date.now())){b.status='需重审';this.store.saveBatch(b);throw Error('数据超过 4 小时，无法发送')}
  if(Date.now()>b.end){b.status='已过期';this.store.saveBatch(b);throw Error('已超过计划发送窗口')}
  b.status='已批准';b.approved=Date.now();this.store.saveBatch(b)
  if(Date.now()>=b.send)await this.sendBatch(b)
 }
 private async dispatch(key:string,force=false){
  const b=this.store.state().batch;if(!b||b.key!==key)throw Error('找不到待发送批次')
  if(!force&&Date.now()<b.send)throw Error('尚未到计划发送时间')
  if(b.status!=='已批准')throw Error('批次尚未审核通过')
  await this.sendBatch(b)
 }
 private async sendBatch(b:NonNullable<State['batch']>){
  if(b.status==='已结束')return
  if(!fresh(this.snapshot,Date.now())){b.status='需重审';this.store.saveBatch(b);throw Error('数据超过 4 小时，无法发送')}
  if(Date.now()>b.end){b.status='已过期';this.store.saveBatch(b);this.store.audit('batch',b.key+' · 超过发送窗口');return}
  const draft=b.draft??{title:'拍摄提醒',body:'请查看本人负责区域的待催拍清单。',source:'ai' as const,updated:b.created}
  for(const line of b.lines){
   const current=this.store.state().grants.find(g=>g.id===line.id)
   if(!current||current.version!==line.version||authorization(current,Date.now())!=='已授权'){line.result='已跳过 · 授权已变化';continue}
   try{const id=await this.feishu.send(line.id,{title:draft.title,lines:draft.body.split(/\r?\n/).filter(Boolean),buttons:[{name:'查看我的进度',token:'overview'}]},b.key+'-'+line.id);line.result='已受理 · '+id}catch(e){line.result='发送失败 · '+(e instanceof Error?e.message:'未知错误')}
  }
  b.status='已结束';this.store.saveBatch(b);this.store.audit('batch',b.key+' · 审核通过并逐人发送')
 }
 private async tick(){
  if(this.tickBusy)return
  const state=this.store.state();if(!state.enabled)return
  const s=slot(state.plan,day(Date.now()));if(!s)return
  const now=Date.now(),b=state.batch
  if((!b||b.date!==s.date)&&now>=s.prep&&now<=s.end){this.tickBusy=true;try{await this.prepare()}finally{this.tickBusy=false};return}
  if(b?.date===s.date&&b.status==='已批准'&&now>=b.send&&now<=b.end){this.tickBusy=true;try{await this.sendBatch(b)}finally{this.tickBusy=false}}
 }
}
