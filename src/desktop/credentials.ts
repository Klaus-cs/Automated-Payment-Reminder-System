import {safeStorage} from 'electron'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'

export type DesktopRuntimeConfig={appId:string;appSecret:string;tenantKey:string;sourceUrl:string;sourceAuth:string;groupChatId?:string}
export type DesktopRuntimeInput={appId:string;appSecret:string;tenantKey?:string;sourceUrl:string;sourceAuth?:string;groupChatId?:string}
type EncryptedConfig={version:1;payload:string}

function filePath(userData:string){return join(userData,'config','feishu-runtime.json')}
function available(){return safeStorage.isEncryptionAvailable()}

export function loadRuntimeConfig(userData:string):DesktopRuntimeConfig|undefined{
 const file=filePath(userData);if(!existsSync(file)||!available())return
 try{
  const raw=JSON.parse(readFileSync(file,'utf8')) as EncryptedConfig
  if(raw.version!==1||!raw.payload)return
  return JSON.parse(safeStorage.decryptString(Buffer.from(raw.payload,'base64'))) as DesktopRuntimeConfig
 }catch{return}
}

export function saveRuntimeConfig(userData:string,config:DesktopRuntimeConfig){
 if(!available())throw Error('Windows 安全存储不可用，无法保存飞书配置')
 const file=filePath(userData);mkdirSync(dirname(file),{recursive:true})
 const encrypted=safeStorage.encryptString(JSON.stringify(config)).toString('base64')
 writeFileSync(file,JSON.stringify({version:1,payload:encrypted}),{encoding:'utf8',mode:0o600})
}

export function runtimeConfigFromEnv():DesktopRuntimeConfig|undefined{
 const appId=process.env.FEISHU_APP_ID??'',appSecret=process.env.FEISHU_APP_SECRET??'',tenantKey=process.env.FEISHU_TENANT_KEY??''
 if(!appId||!appSecret)return
 return {appId,appSecret,tenantKey,sourceUrl:process.env.SOURCE_URL??'',sourceAuth:process.env.SOURCE_AUTH??'',groupChatId:process.env.FEISHU_GROUP_CHAT_ID??''}
}

export function normalizeRuntimeConfig(input:DesktopRuntimeInput):DesktopRuntimeConfig{
 const appId=input.appId.trim(),appSecret=input.appSecret.trim(),sourceUrl=input.sourceUrl.trim()
 if(!/^cli_[A-Za-z0-9_-]+$/.test(appId))throw Error('App ID 格式不正确，应以 cli_ 开头')
 if(!appSecret)throw Error('App Secret 不能为空')
 if(!/^https?:\/\//i.test(sourceUrl))throw Error('数据源地址必须以 http:// 或 https:// 开头')
 const groupChatId=(input.groupChatId??'').trim()
 if(groupChatId&&!/^oc_[A-Za-z0-9_-]+$/.test(groupChatId))throw Error('群聊 ID 格式不正确，应以 oc_ 开头')
 return {appId,appSecret,tenantKey:(input.tenantKey??'').trim(),sourceUrl,sourceAuth:(input.sourceAuth??'').trim(),groupChatId}
}
