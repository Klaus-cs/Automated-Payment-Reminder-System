import {app,BrowserWindow,ipcMain,Menu,Tray,nativeImage,shell} from 'electron'
import {join} from 'node:path'
import {AppService} from '../core/service'
let win:BrowserWindow|undefined,tray:Tray|undefined,service:AppService,quitting=false
const data=join(app.getPath('userData'),'data','photodesk.sqlite')
function create(){
 win=new BrowserWindow({width:1220,height:820,minWidth:980,minHeight:650,show:false,webPreferences:{preload:join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}})
 win.loadFile(join(__dirname,'../ui/index.html'));win.once('ready-to-show',()=>win?.show());win.on('close',e=>{if(!quitting){e.preventDefault();win?.hide()}})
}
app.whenReady().then(()=>{
 if(!app.requestSingleInstanceLock()){app.quit();return}service=new AppService(data,{mode:(process.env.FEISHU_MODE==='live'?'live':'demo'),appId:process.env.FEISHU_APP_ID??'',appSecret:process.env.FEISHU_APP_SECRET??'',tenantKey:process.env.FEISHU_TENANT_KEY??''})
 ipcMain.handle('state',()=>service.view())
 ipcMain.handle('command',(_,c)=>service.execute(c))
 ipcMain.handle('open',(_,url)=>{if(/^https:\/\//.test(url))return shell.openExternal(url)})
 create();tray=new Tray(nativeImage.createEmpty());const menu=Menu.buildFromTemplate([{label:'打开催拍工作台',click:()=>{win?.show();win?.focus()}},{label:'退出',click:()=>{quitting=true;app.quit()}}]);tray.setToolTip('催拍工作台');tray.setContextMenu(menu)
 app.on('second-instance',()=>{win?.show();win?.focus()})
})
app.on('before-quit',()=>{quitting=true;service?.close()})
