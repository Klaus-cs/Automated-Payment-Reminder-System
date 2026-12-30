import {randomUUID} from 'node:crypto'
import {Store} from './db'
import {authorization,command,day,fresh,initialPlan,slot,totals,type Card,type Command,type Draft,type Grant,type Identity,type Reply,type Snapshot,type State} from './model'
import {demo,emptySnapshot,readSource} from './source'
import {Feishu,type FeishuConfig} from './feishu'
export class AppService {
 readonly store:Store
 private snapshot:Snapshot
 private sourceReady:boolean
 private feishu:Feishu
 private appId:string
 private tenantKey:string
 private groupChatId:string
 private lastSync=0
 private lastSourceAttempt=0
 private timer?:NodeJS.Timeout
 private tickBusy=false
 private syncing=false
 private sending=new Set<string>()
 constructor(file:string,config:FeishuConfig={mode:'demo',appId:'',appSecret:''}){
  this.appId=config.appId||process.env.FEISHU_APP_ID||'';this.tenantKey=config.tenantKey||process.env.FEISHU_TENANT_KEY||''
  this.store=new Store(file);const state=this.store.state();this.groupChatId=config.groupChatId||process.env.FEISHU_GROUP_CHAT_ID||state.groupChatId||'';const liveSnapshotReady=Boolean(state.snapshot&&process.env.SOURCE_URL&&this.store.meta('source_mode')==='live');this.sourceReady=config.mode==='demo'||liveSnapshotReady;this.snapshot=config.mode==='live'?(liveSnapshotReady?state.snapshot!:emptySnapshot(Date.now())):(state.snapshot??demo(Date.now()));this.lastSync=this.snapshot.synced
  if(!state.snapshot&&config.mode==='demo'){this.store.saveSnapshot(this.snapshot);this.store.meta('source_mode','demo')}
  if(config.mode==='live'&&!this.sourceReady)this.store.setError('真实模式未同步数据，请配置 SOURCE_URL')
  if(!state.grants.length&&config.mode==='demo'){
   for(const [id,name,area] of [['ou_demo01','张三','华北区域'],['ou_demo02','李四','江苏区域'],['ou_demo03','王五','粤东区域'],['ou_demo04','赵六','浙江区域']])this.store.addGrant({id,name,area,enabled:true,expires:Date.now()+30*86400000,version:1})
  }
  this.feishu=new Feishu({...config,groupChatId:this.groupChatId},(i,t)=>this.message(i,t),(i,v)=>this.card(i,v));this.feishu.start()
  if(config.mode==='live'&&process.env.SOURCE_URL)void this.sync().catch(e=>this.store.setError(e instanceof Error?e.message:'数据源同步失败'))
  this.timer=setInterval(()=>void this.tick(),30_000);this.timer.unref?.();void this.tick()
 }
 close(){if(this.timer)clearInterval(this.timer);this.feishu.close();this.store.close()}
 setTenantKey(tenantKey:string){this.tenantKey=tenantKey;this.feishu.setTenantKey(tenantKey)}
 setGroupChatId(groupChatId:string){this.groupChatId=groupChatId.trim();this.store.setGroupChatId(this.groupChatId)}
 state():State{return {...this.store.state(),snapshot:this.snapshot}}
 async sync(url?:string,auth?:string){if(this.syncing)throw Error('数据源同步正在进行');this.syncing=true;this.lastSourceAttempt=Date.now();try{const endpoint=url??process.env.SOURCE_URL;if(!endpoint){if(this.feishu.mode==='live'){this.store.setError('真实模式未配置 SOURCE_URL');throw Error('真实模式未配置 SOURCE_URL')}this.snapshot=demo(Date.now());this.sourceReady=true;this.store.saveSnapshot(this.snapshot);this.store.meta('source_mode','demo');this.store.setError('演示数据 · 未连接真实数据源');return this.snapshot}const s=await readSource(endpoint,auth??process.env.SOURCE_AUTH);this.snapshot=s;this.sourceReady=true;this.lastSync=s.synced;this.store.saveSnapshot(s);this.store.meta('source_mode','live');this.store.setError('');return s}finally{this.syncing=false}}
 async execute(raw:unknown):Promise<Reply>{const c=command.parse(raw);const state=this.store.state();let card:Card|undefined
  switch(c.op){
   case 'view':case 'simulate':card=this.overview(c.op==='simulate'?undefined:undefined);break
   case 'sync': await this.sync();break
   case 'plan':this.store.setPlan(c.value);break
   case 'enabled':this.store.setEnabled(c.value);break
   case 'group':this.setGroupChatId(c.value);break
   case 'bind':{const now=Date.now(),existing=state.grants.find(g=>g.id===c.value.id);if(existing&&existing.area!==c.value.area&&authorization(existing,now)==='已授权')throw Error('该 Open ID 已绑定其他区域，请先停用原授权');const g:Grant={id:c.value.id,name:c.value.name,area:c.value.area,enabled:true,expires:now+c.value.duration*86400000,version:(existing?.version??0)+1,app:this.appId,tenant:this.tenantKey};this.store.addGrant(g);break}
   case 'stop':this.store.stopGrant(c.id,c.reason);break
   case 'prepare':await this.prepare();break
   case 'decide':await this.decide(c.key,c.action);break
   case 'edit-draft':await this.editDraft(c.key,c.title,c.body);break
   case 'dispatch':await this.dispatch(c.key,Boolean(c.force));break
   case 'preview':{const g=state.grants.find(x=>x.id===c.id);card=g?this.overview(g):this.denied();break}
  }
  return {view:this.view(),card}
 }
 view(){const s=this.store.state(),areas=this.snapshot.areas.map(a=>({...a,...totals(this.snapshot.points.filter(p=>p.area===a.id))}));const summary=totals(this.snapshot.points);return {grants:s.grants,candidates:[],plan:s.plan,snapshot:undefined,batch:s.batch,history:s.history,error:s.error,enabled:s.enabled,revision:s.revision,groupChatId:s.groupChatId,demo:this.feishu.mode==='demo',connected:this.feishu.mode==='live'&&this.feishu.isReady(),now:Date.now(),source:this.snapshot.source,synced:this.snapshot.synced,areas,logs:this.store.logs(),summary,today:Date.now(),ok:this.sourceReady&&fresh(this.snapshot,Date.now())}}
 private overview(g?:Grant):Card{const p=g?this.snapshot.points.filter(x=>x.area===this.snapshot.areas.find(a=>a.name===g.area)?.id):this.snapshot.points;const t=totals(p);return {title:g?g.area:'全国演示概览',lines:[`完成率 ${t.rate} · 已完成 ${t.done}/${t.all} · 待催拍 ${t.todo}`,`数据截至 ${new Date(this.snapshot.source).toLocaleString('zh-CN')}`],buttons:[{name:'待催拍明细',token:'pending'},{name:'刷新',token:'refresh'}]}}
 private denied():Card{return {title:'暂无查看权限',lines:['请联系催拍负责人确认授权'],buttons:[]}}
 private stale():Card{return {title:'数据暂不可用',lines:['数据源超过 4 小时未更新，请稍后重试'],buttons:[]}}
 private genericDraft(updated=Date.now()):Draft{return {title:'拍摄提醒 · 请及时跟进',body:'请点击下方按钮查看本人负责区域的待催拍点位，并跟进拍摄进度。',source:'ai',updated}}
 private generateDraft(_: {area:string;points:Snapshot['points']}[]):Draft{return this.genericDraft()}
 private identityAllowed(g:Grant,id:Identity){return this.feishu.mode==='demo'||(g.app===id.app&&g.tenant===id.tenant)}
 private detail(g:Grant):Card{const areaId=this.snapshot.areas.find(a=>a.name===g.area)?.id;const points=this.snapshot.points.filter(p=>p.area===areaId&&p.status!=='uploaded'&&p.status!=='long_missing');const t=totals(points);return {title:g.area+' · 待催拍明细',lines:[`待催拍 ${t.todo} 个点位`,`数据截至 ${new Date(this.snapshot.source).toLocaleString('zh-CN')}`,...points.map(p=>`${p.shop} · ${p.name} · ${p.status==='dropped'?'本月断档':'待补拍'}`)],buttons:[{name:'刷新',token:'refresh'}]}}
 private async message(id:Identity,_text:string){const g=this.store.state().grants.find(x=>x.id===id.person);if(!this.sourceReady||!g||authorization(g,Date.now())!=='已授权'||!this.identityAllowed(g,id)){this.store.audit('deny',id.person+' · 数据源、企业、应用或身份未就绪');if(this.feishu.mode==='live')return;return this.feishu.sendText(id.person,'暂无查看权限',randomUUID())}if(!fresh(this.snapshot,Date.now())){await this.feishu.send(id.person,this.stale(),randomUUID());return}await this.feishu.send(id.person,this.overview(g),randomUUID())}
 private async card(id:Identity,value:Record<string,unknown>){const g=this.store.state().grants.find(x=>x.id===id.person);if(!this.sourceReady||!g||authorization(g,Date.now())!=='已授权'||!this.identityAllowed(g,id))return this.denied();if(!fresh(this.snapshot,Date.now()))return this.stale();return value.token==='pending'?this.detail(g):this.overview(g)}
 private async prepare(){
  const state=this.store.state(),p=state.plan,s=slot(p,day(Date.now()))
  if(!s){this.store.audit('batch','今日没有有效排期');return}
  if(!this.sourceReady){this.store.audit('batch','真实数据源未就绪，暂停生成');return}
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
  if(this.containsRegionName(title,body))throw Error('文案不能包含区域名称或区域统计')
  b.draft={title,body,source:'manual',updated:Date.now()};this.store.saveBatch(b);this.store.audit('batch',key+' · 已修改审核文案')
 }
 private async decide(key:string,action:string){
  const b=this.store.state().batch;if(!b||b.key!==key)throw Error('找不到待审核批次')
  if(action==='reject'||action==='cancel'){b.status=action==='reject'?'已驳回':'已取消';this.store.saveBatch(b);this.store.audit('batch',key+' · '+b.status);return}
  if(action!=='approve')return
  if(b.status!=='待审核'){this.store.audit('batch',key+' · 重复审核已忽略');return}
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
  if(b.status==='已结束'||this.sending.has(b.key))return
  if(!this.store.state().enabled){this.store.audit('batch',b.key+' · 提醒已暂停，未发送');return}
  if(!this.sourceReady){this.store.audit('batch',b.key+' · 真实数据源未就绪，未发送');return}
  if(!fresh(this.snapshot,Date.now())){b.status='需重审';this.store.saveBatch(b);throw Error('数据超过 4 小时，无法发送')}
  if(Date.now()>b.end){b.status='已过期';this.store.saveBatch(b);this.store.audit('batch',b.key+' · 超过发送窗口');return}
   if(this.feishu.mode==='live'&&!this.groupChatId){b.groupResult='发送失败 · 未配置负责人群聊 ID';b.status='群聊失败';this.store.saveBatch(b);this.store.audit('batch',b.key+' · 未配置负责人群聊，已阻止私聊分发');return}
  this.sending.add(b.key)
  try{
    const draft=this.safeDraft(b.draft??this.genericDraft(b.created));let requiresReview=false
    const people=b.lines.flatMap(line=>{
     const current=this.store.state().grants.find(g=>g.id===line.id)
     const areaId=current?this.snapshot.areas.find(a=>a.name===current.area)?.id:undefined
     const points=areaId?this.snapshot.points.filter(x=>x.area===areaId&&x.status!=='uploaded'&&x.status!=='long_missing'):[]
     return current&&authorization(current,Date.now())==='已授权'&&points.length?[{id:current.id,name:current.name}]:[]
    })
    if(this.groupChatId&&people.length&&!b.groupResult){
     try{const id=await this.feishu.sendGroupNotice(this.groupChatId,people,b.key);b.groupResult='已发送 · '+id;this.store.saveBatch(b)}
     catch(e){b.groupResult='发送失败 · '+(e instanceof Error?e.message:'未知错误');b.status='群聊失败';this.store.saveBatch(b);this.store.audit('batch',b.key+' · 群聊提醒失败，已阻止私聊分发');return}
    }
   for(const line of b.lines){
    if(line.result?.startsWith('已受理')||line.result?.startsWith('发送失败'))continue
    const current=this.store.state().grants.find(g=>g.id===line.id)
    if(!current||current.version!==line.version||authorization(current,Date.now())!=='已授权'){line.result='已跳过 · 授权已变化';continue}
    const areaId=this.snapshot.areas.find(a=>a.name===current.area)?.id
    const points=this.snapshot.points.filter(x=>x.area===areaId&&x.status!=='uploaded'&&x.status!=='long_missing')
    if(!points.length){line.result='已跳过 · 已完成';continue}
    const before=new Set(line.points.map(x=>x.id)),after=new Set(points.map(x=>x.id))
    if(before.size!==after.size||[...before].some(x=>!after.has(x))){line.result='已跳过 · 点位已变化，需重审';requiresReview=true;continue}
    try{const id=await this.feishu.send(line.id,{title:draft.title,lines:draft.body.split(/\r?\n/).filter(Boolean),buttons:[{name:'查看我的进度',token:'overview'}]},b.key+'-'+line.id);line.result='已受理 · '+id}catch(e){line.result='发送失败 · '+(e instanceof Error?e.message:'未知错误')}
   }
   b.status=requiresReview?'需重审':'已结束';this.store.saveBatch(b);this.store.audit('batch',b.key+(requiresReview?' · 点位变化，需重审':' · 审核通过并逐人发送'))
  }finally{this.sending.delete(b.key)}
 }
 private containsRegionName(title:string,body:string){const names=this.snapshot.areas.map(x=>x.name);return names.some(name=>title.includes(name)||body.includes(name))}
 private safeDraft(draft:Draft):Draft{return this.containsRegionName(draft.title,draft.body)?this.genericDraft(draft.updated):draft}
 private async tick(){
  if(this.tickBusy)return
  if(this.feishu.mode==='live'&&process.env.SOURCE_URL&&(!this.sourceReady||Date.now()-this.lastSourceAttempt>=30*60*1000)){try{await this.sync()}catch(e){this.store.setError(e instanceof Error?e.message:'数据源同步失败')}return}
  const state=this.store.state();if(!state.enabled)return
  const s=slot(state.plan,day(Date.now()));if(!s)return
  const now=Date.now(),b=state.batch
  if((!b||b.date!==s.date)&&now>=s.prep&&now<=s.end){this.tickBusy=true;try{await this.prepare()}finally{this.tickBusy=false};return}
  if(b?.date===s.date&&b.status==='已批准'&&now>=b.send&&now<=b.end){this.tickBusy=true;try{await this.sendBatch(b)}finally{this.tickBusy=false}}
 }
}
