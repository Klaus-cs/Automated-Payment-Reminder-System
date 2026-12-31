import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {createServer} from 'node:http'
import {shell} from 'electron'
import type {DesktopRuntimeConfig} from './credentials'

export type FeishuLoginProfile={openId:string;name:string;email?:string;tenantKey?:string}
const authorizationEndpoint='https://accounts.feishu.cn/open-apis/authen/v1/authorize'
const tokenEndpoint='https://open.feishu.cn/open-apis/authen/v2/oauth/token'
const userInfoEndpoint='https://open.feishu.cn/open-apis/authen/v1/user_info'
const redirectUri=process.env.FEISHU_OAUTH_REDIRECT_URI??'http://localhost:18888/oauth/callback'

function base64url(data:Buffer){return data.toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function createPkce(){const verifier=base64url(randomBytes(48));const challenge=base64url(createHash('sha256').update(verifier).digest());return {verifier,challenge}}
function responseMessage(title:string,detail:string){return `<!doctype html><meta charset="utf-8"><title>${title}</title><style>body{font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:40px;color:#14243d}h1{font-size:22px}</style><h1>${title}</h1><p>${detail}</p><p>可以关闭此窗口，返回催拍工作台。</p>`}

async function receiveCode(expectedState:string){
 const target=new URL(redirectUri),port=Number(target.port||80),host=target.hostname
 if(!['localhost','127.0.0.1'].includes(host))throw Error('OAuth 回调地址必须是本机 localhost 或 127.0.0.1')
 return await new Promise<string>((resolve,reject)=>{
  let settled=false
  const server=createServer((req,res)=>{
   try{
    const current=new URL(req.url??'/',redirectUri)
    if(current.pathname!==target.pathname){res.writeHead(404);res.end();return}
    const state=current.searchParams.get('state')
    const error=current.searchParams.get('error')
    if(error){res.writeHead(400,{'content-type':'text/html; charset=utf-8'});res.end(responseMessage('飞书授权未完成',error));finish(new Error('飞书授权被取消'));return}
    if(state!==expectedState){res.writeHead(400,{'content-type':'text/html; charset=utf-8'});res.end(responseMessage('授权校验失败','state 不匹配'));finish(new Error('飞书 OAuth state 校验失败'));return}
    const code=current.searchParams.get('code');if(!code){res.writeHead(400,{'content-type':'text/html; charset=utf-8'});res.end(responseMessage('授权失败','未收到授权码'));finish(new Error('飞书 OAuth 未返回 code'));return}
    res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(responseMessage('飞书授权成功','正在返回催拍工作台'))
    finish(undefined,code)
   }catch(e){finish(e instanceof Error?e:Error('飞书回调解析失败'))}
  })
  const timer=setTimeout(()=>finish(Error('飞书授权超时，请重新点击授权登录')),5*60*1000)
  const finish=(error?:Error,code?:string)=>{if(settled)return;settled=true;clearTimeout(timer);server.close();error?reject(error):resolve(code!)}
  server.once('error',(error:any)=>finish(error?.code==='EADDRINUSE'?Error(`OAuth 回调端口已被占用：${port}`):error))
  server.listen(port,host)
 })
}

async function exchangeCode(config:DesktopRuntimeConfig,code:string,verifier:string){
 const response=await fetch(tokenEndpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({grant_type:'authorization_code',client_id:config.appId,client_secret:config.appSecret,code,redirect_uri:redirectUri,code_verifier:verifier})})
 const body=await response.json() as any,data=body?.data??body
 const detail=body?.error_description??body?.error??body?.msg??`HTTP ${response.status}`
 if(!response.ok||body?.code&&body.code!==0||!data?.access_token)throw Error(`飞书 token 交换失败：${detail}`)
 return String(data.access_token)
}

async function userInfo(token:string){
 const response=await fetch(userInfoEndpoint,{headers:{Authorization:`Bearer ${token}`}})
 const body=await response.json() as any,data=body?.data??body
 if(!response.ok||body?.code&&body.code!==0||!data?.open_id)throw Error(`飞书用户信息读取失败：${body?.msg??response.status}`)
 return {openId:String(data.open_id),name:String(data.name??data.en_name??data.open_id),email:data.email?String(data.email):undefined,tenantKey:data.tenant_key?String(data.tenant_key):undefined}
}

export async function loginWithFeishu(config:DesktopRuntimeConfig):Promise<FeishuLoginProfile>{
 if(!config.appId||!config.appSecret)throw Error('请先完成飞书应用配置')
 const state=randomUUID(),pkce=createPkce(),url=new URL(authorizationEndpoint)
 url.searchParams.set('client_id',config.appId);url.searchParams.set('response_type','code');url.searchParams.set('redirect_uri',redirectUri);url.searchParams.set('scope','contact:user.base:readonly');url.searchParams.set('state',state);url.searchParams.set('code_challenge',pkce.challenge);url.searchParams.set('code_challenge_method','S256');url.searchParams.set('prompt','consent')
 const codePromise=receiveCode(state);await shell.openExternal(url.toString());return userInfo(await exchangeCode(config,await codePromise,pkce.verifier))
}
