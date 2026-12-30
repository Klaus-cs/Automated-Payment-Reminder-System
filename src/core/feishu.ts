import * as lark from '@larksuiteoapi/node-sdk'
import type {Card,Identity} from './model'
export type FeishuMode='demo'|'live'
export type FeishuConfig={mode:FeishuMode;appId:string;appSecret:string;tenantKey?:string;groupChatId?:string}
export class Feishu {
 private client:any
 private ws:any
 private ready=false
 readonly mode:FeishuMode
 constructor(private config:FeishuConfig,private onMessage:(id:Identity,text:string)=>Promise<void>,private onCard:(id:Identity,value:Record<string,unknown>)=>Promise<Card|undefined>){
  this.mode=config.mode
  if(config.mode==='live'&&config.appId&&config.appSecret){
   this.client=new lark.Client({appId:config.appId,appSecret:config.appSecret,domain:lark.Domain.Feishu})
  }
 }
 start(){
  if(this.mode!=='live'||!this.config.appId||!this.config.appSecret)return
  const dispatcher=new lark.EventDispatcher({})
   dispatcher.register({ 'im.message.receive_v1': async (data:any)=>{const x=data?.sender?.sender_id??data?.event?.sender?.sender_id; if(x?.open_id){const raw=String(data?.message?.content??data?.event?.message?.content??'');let text=raw;try{text=JSON.parse(raw)?.text??raw}catch{}await this.onMessage({app:String(data?.app_id??data?.header?.app_id??data?.event?.app_id??this.config.appId),tenant:String(data?.tenant_key??data?.header?.tenant_key??data?.event?.tenant_key??this.config.tenantKey??''),person:x.open_id},text)}} })
  dispatcher.register({ 'card.action.trigger': async (data:any)=>{const x=data?.operator??data?.event?.operator;const person=x?.open_id??data?.open_id??data?.event?.open_id;const result=person?await this.onCard({app:String(data?.app_id??data?.header?.app_id??data?.event?.app_id??this.config.appId),tenant:String(data?.tenant_key??data?.header?.tenant_key??data?.event?.tenant_key??this.config.tenantKey??''),person},data?.action?.value??data?.event?.action?.value??{}):undefined;return result?{toast:{type:'success',content:'已处理'},card:result}:undefined} })
  this.ws=new lark.WSClient({appId:this.config.appId,appSecret:this.config.appSecret,domain:lark.Domain.Feishu,loggerLevel:lark.LoggerLevel.warn,onReady:()=>{this.ready=true},onError:()=>{this.ready=false}})
  this.ws.start({eventDispatcher:dispatcher})
 }
 isReady(){return this.mode==='demo'||this.ready}
 setTenantKey(tenantKey:string){this.config.tenantKey=tenantKey}
 close(){this.ws?.close?.({});this.ready=false}
 async send(user:string,card:Card,uuid:string){if(this.mode==='demo')return `demo-${uuid}`;if(!this.client)throw Error('飞书未配置');const content=JSON.stringify({schema:'2.0',config:{enable_forward:false},body:{elements:[{tag:'markdown',content:'**'+card.title+'**\\n'+card.lines.join('\\n')},{tag:'column_set',columns:card.buttons.map(b=>({tag:'column',elements:[{tag:'button',text:{tag:'plain_text',content:b.name},behaviors:[{type:'callback',value:{token:b.token}}]}]}))}]}});const r=await this.client.im.v1.message.create({params:{receive_id_type:'open_id'},data:{receive_id:user,msg_type:'interactive',content}});return r?.data?.message_id??`unknown-${uuid}`}
 async sendText(user:string,text:string,uuid:string){return this.send(user,{title:text,lines:[],buttons:[]},uuid)}
 async sendGroupNotice(groupChatId:string,people:{id:string;name:string}[],uuid:string){
  if(this.mode==='demo')return `demo-group-${uuid}`
  if(!this.client)throw Error('飞书未配置')
  if(!groupChatId)throw Error('未配置飞书群聊 ID')
  const content=JSON.stringify({zh_cn:{title:'催拍提醒',content:[[
   {tag:'text',text:'请相关负责人查看机器人私聊中的“查看我的进度”。群内不展示业务明细。 '},
   ...people.flatMap((person,index)=>index?([{tag:'text',text:'、'},{tag:'at',user_id:person.id,user_name:person.name}]):[{tag:'at',user_id:person.id,user_name:person.name}])
  ]]}})
  const r=await this.client.im.v1.message.create({params:{receive_id_type:'chat_id'},data:{receive_id:groupChatId,msg_type:'post',content}})
  return r?.data?.message_id??`unknown-group-${uuid}`
 }
}
