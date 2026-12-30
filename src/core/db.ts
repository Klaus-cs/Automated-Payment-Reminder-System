import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
import type {Audit,Grant,Plan,Snapshot,State} from './model'
export class Store {
 readonly db:DatabaseSync
 constructor(file:string){
  mkdirSync(dirname(file),{recursive:true}); this.db=new DatabaseSync(file)
  this.db.exec(`PRAGMA journal_mode=WAL;
   CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS grants(id TEXT PRIMARY KEY,name TEXT NOT NULL,area TEXT NOT NULL,enabled INTEGER NOT NULL,expires INTEGER NOT NULL,version INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,time INTEGER NOT NULL,kind TEXT NOT NULL,detail TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS snapshots(month TEXT PRIMARY KEY,source INTEGER NOT NULL,synced INTEGER NOT NULL,payload TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS batches(key TEXT PRIMARY KEY,payload TEXT NOT NULL);
  `)
  try{this.db.exec("ALTER TABLE grants ADD COLUMN tenant TEXT NOT NULL DEFAULT ''")}catch{}
  try{this.db.exec("ALTER TABLE grants ADD COLUMN app TEXT NOT NULL DEFAULT ''")}catch{}
 }
 meta(k:string, v?:string){const q=this.db.prepare('SELECT v FROM meta WHERE k=?').get(k) as {v:string}|undefined;if(v!==undefined)this.db.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k,v);return q?.v}
 state():Pick<State,'grants'|'candidates'|'plan'|'snapshot'|'batch'|'history'|'error'|'enabled'|'revision'|'groupChatId'>{
  const grants=this.db.prepare('SELECT id,name,area,enabled,expires,version,tenant,app FROM grants').all().map((x:any)=>({...x,enabled:Boolean(x.enabled)})) as Grant[]
  const rawPlan=this.meta('plan'),rawSnapshot=this.db.prepare('SELECT payload FROM snapshots ORDER BY synced DESC LIMIT 1').get() as {payload:string}|undefined
  const batches=this.db.prepare('SELECT payload FROM batches ORDER BY key DESC').all().map((x:any)=>JSON.parse(x.payload))
  return {grants,candidates:[],plan:rawPlan?JSON.parse(rawPlan):{time:'10:15',days:[1,2,3,4,5,6,0],exceptions:{},paused:false},snapshot:rawSnapshot?JSON.parse(rawSnapshot.payload):undefined,batch:batches[0],history:batches.slice(1),error:this.meta('error')??'',enabled:this.meta('enabled')==='1',revision:Number(this.meta('revision')??0),groupChatId:this.meta('group_chat_id')??''}
 }
 setPlan(plan:Plan){this.meta('plan',JSON.stringify(plan));this.audit('plan','排期已保存')}
 setEnabled(v:boolean){this.meta('enabled',v?'1':'0');this.audit('system',v?'提醒已启用':'提醒已暂停')}
 setGroupChatId(id:string){this.meta('group_chat_id',id);this.audit('group',id?'已配置飞书群聊提醒':'已清除飞书群聊提醒')}
 setError(s:string){this.meta('error',s)}
 saveSnapshot(s:Snapshot){this.db.prepare('INSERT INTO snapshots(month,source,synced,payload) VALUES(?,?,?,?) ON CONFLICT(month) DO UPDATE SET source=excluded.source,synced=excluded.synced,payload=excluded.payload').run(s.month,s.source,s.synced,JSON.stringify(s))}
 addGrant(g:Grant){this.db.prepare('INSERT INTO grants(id,name,area,enabled,expires,version,tenant,app) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,area=excluded.area,enabled=excluded.enabled,expires=excluded.expires,version=excluded.version,tenant=excluded.tenant,app=excluded.app').run(g.id,g.name,g.area,g.enabled?1:0,g.expires,g.version,g.tenant??'',g.app??'');this.audit('grant',`${g.name} · ${g.area} · ${g.enabled?'授权':'停用'}`)}
 stopGrant(id:string,reason:string){const g=this.db.prepare('SELECT name,area,version FROM grants WHERE id=?').get(id) as any;if(!g)throw Error('负责人不在风控白名单');this.db.prepare('UPDATE grants SET enabled=0,version=version+1 WHERE id=?').run(id);this.audit('grant',`${g.name} · ${g.area} · 停用 · ${reason}`)}
 bump(id:string){this.db.prepare('UPDATE grants SET version=version+1 WHERE id=?').run(id)}
 saveBatch(b:any){this.db.prepare('INSERT INTO batches(key,payload) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload').run(b.key,JSON.stringify(b))}
 audit(kind:string,detail:string){this.db.prepare('INSERT INTO audit(time,kind,detail) VALUES(?,?,?)').run(Date.now(),kind,detail)}
 logs():Audit[]{return this.db.prepare('SELECT time,kind,detail FROM audit ORDER BY id DESC LIMIT 100').all() as Audit[]}
 close(){this.db.close()}
}
