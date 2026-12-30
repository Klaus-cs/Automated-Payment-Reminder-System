import {app,BrowserWindow,ipcMain,Menu,Tray,nativeImage,shell} from 'electron'
import {join} from 'node:path'
import {AppService} from '../core/service'
import {loadRuntimeConfig,runtimeConfigFromEnv,saveRuntimeConfig,type DesktopRuntimeConfig} from './credentials'
import {loginWithFeishu} from './oauth'
let win:BrowserWindow|undefined,tray:Tray|undefined,service:AppService,quitting=false,runtime:DesktopRuntimeConfig|undefined
const data=join(app.getPath('userData'),'data','photodesk.sqlite')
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
 const live=Boolean(runtime?.appId&&runtime?.appSecret);service=new AppService(data,{mode:live?'live':'demo',appId:runtime?.appId??'',appSecret:runtime?.appSecret??'',tenantKey:runtime?.tenantKey??'',groupChatId:runtime?.groupChatId??''})
 ipcMain.handle('state',()=>service.view())
 ipcMain.handle('command',(_,c)=>service.execute(c))
 ipcMain.handle('feishu-login',async()=>{if(!runtime)throw Error('请先通过 live:local 完成首次飞书应用配置');const profile=await loginWithFeishu(runtime);if(profile.tenantKey){runtime.tenantKey=profile.tenantKey;service.setTenantKey(profile.tenantKey);try{saveRuntimeConfig(app.getPath('userData'),runtime)}catch(e){console.warn(e instanceof Error?e.message:'租户配置保存失败')}}return profile})
 ipcMain.handle('open',(_,url)=>{if(/^https:\/\//.test(url))return shell.openExternal(url)})
 create();tray=new Tray(nativeImage.createEmpty());const menu=Menu.buildFromTemplate([{label:'打开催拍工作台',click:()=>{win?.show();win?.focus()}},{label:'退出',click:()=>{quitting=true;app.quit()}}]);tray.setToolTip('催拍工作台');tray.setContextMenu(menu)
 app.on('second-instance',()=>{win?.show();win?.focus()})
})
app.on('before-quit',()=>{quitting=true;service?.close()})
