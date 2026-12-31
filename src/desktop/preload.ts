import {contextBridge,ipcRenderer} from 'electron'
contextBridge.exposeInMainWorld('photodesk',{state:()=>ipcRenderer.invoke('state'),command:(c:unknown)=>ipcRenderer.invoke('command',c),open:(url:string)=>ipcRenderer.invoke('open',url),login:()=>ipcRenderer.invoke('feishu-login'),configure:(c:unknown)=>ipcRenderer.invoke('save-feishu-config',c)})
