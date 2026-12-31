import {app,BrowserWindow,ipcMain,Menu,Tray,nativeImage,shell} from 'electron'
import {join} from 'node:path'
import {AppService} from '../core/service'
import {loadRuntimeConfig,normalizeRuntimeConfig,runtimeConfigFromEnv,saveRuntimeConfig,type DesktopRuntimeConfig,type DesktopRuntimeInput} from './credentials'
import {loginWithFeishu} from './oauth'
let win:BrowserWindow|undefined,tray:Tray|undefined,service:AppService,quitting=false,runtime:DesktopRuntimeConfig|undefined
const data=join(app.getPath('userData'),'data','photodesk.sqlite')
function startService(config:DesktopRuntimeConfig|undefined){
 service?.close()
 runtime=config
 if(config?.sourceUrl)process.env.SOURCE_URL=config.sourceUrl
 else delete process.env.SOURCE_URL
 if(config?.sourceAuth)process.env.SOURCE_AUTH=config.sourceAuth
 else delete process.env.SOURCE_AUTH
 const live=Boolean(config?.appId&&config?.appSecret)
 service=new AppService(data,{mode:live?'live':'demo',appId:config?.appId??'',appSecret:config?.appSecret??'',tenantKey:config?.tenantKey??'',groupChatId:config?.groupChatId??''})
}
function create(){
 win=new BrowserWindow({width:1220,height:820,minWidth:980,minHeight:650,show:false,webPreferences:{preload:join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}})
 win.loadFile(join(__dirname,'../ui/index.html'));win.once('ready-to-show',()=>win?.show());win.on('close',e=>{if(!quitting){e.preventDefault();win?.hide()}})
}
app.whenReady().then(()=>{
 if(!app.requestSingleInstanceLock()){app.quit();return}
 const forceConfig=process.env.FEISHU_FORCE_CONFIG==='1',stored=forceConfig?undefined:loadRuntimeConfig(app.getPath('userData')),fromEnv=runtimeConfigFromEnv();runtime=fromEnv??stored
 if(fromEnv&&(forceConfig||!stored)){try{saveRuntimeConfig(app.getPath('userData'),fromEnv)}catch(e){console.warn(e instanceof Error?e.message:'飞书配置保存失败')}}
 if(runtime?.sourceUrl&&!process.env.SOURCE_URL)process.env.SOURCE_URL=runtime.sourceUrl
 if(runtime?.sourceAuth&&!process.env.SOURCE_AUTH)process.env.SOURCE_AUTH=runtime.sourceAuth
 startService(runtime)
 ipcMain.handle('state',()=>service.view())
 ipcMain.handle('command',(_,c)=>service.execute(c))
 ipcMain.handle('save-feishu-config',async(_,input:DesktopRuntimeInput)=>{const config=normalizeRuntimeConfig(input);saveRuntimeConfig(app.getPath('userData'),config);startService(config);return service.view()})
 ipcMain.handle('feishu-login',async()=>{if(!runtime)throw Error('请先在“首次配置”中完成飞书应用配置');const profile=await loginWithFeishu(runtime);if(profile.tenantKey){runtime.tenantKey=profile.tenantKey;service.setTenantKey(profile.tenantKey);try{saveRuntimeConfig(app.getPath('userData'),runtime)}catch(e){console.warn(e instanceof Error?e.message:'租户配置保存失败')}}return profile})
 ipcMain.handle('open',(_,url)=>{if(/^https:\/\//.test(url))return shell.openExternal(url)})
 create();tray=new Tray(nativeImage.createEmpty());const menu=Menu.buildFromTemplate([{label:'打开催拍工作台',click:()=>{win?.show();win?.focus()}},{label:'退出',click:()=>{quitting=true;app.quit()}}]);tray.setToolTip('催拍工作台');tray.setContextMenu(menu)
 app.on('second-instance',()=>{win?.show();win?.focus()})
})
app.on('before-quit',()=>{quitting=true;service?.close()})
