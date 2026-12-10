// 安全桥：只公开工作台需要的固定IPC入口，不暴露文件系统或任意命令。
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('studio',{
  bootstrap:()=>ipcRenderer.invoke('bootstrap'),importImage:()=>ipcRenderer.invoke('import'),
  start:options=>ipcRenderer.invoke('start',options),frame:data=>ipcRenderer.invoke('frame',data),
  stop:()=>ipcRenderer.invoke('stop'),output:()=>ipcRenderer.invoke('output'),logs:()=>ipcRenderer.invoke('logs'),
  xmaxStatus:()=>ipcRenderer.invoke('xmax-status'),xmaxSave:options=>ipcRenderer.invoke('xmax-save',options),
  xmaxForget:()=>ipcRenderer.invoke('xmax-forget'),xmaxPrepare:options=>ipcRenderer.invoke('xmax-prepare',options),
  xmaxStop:options=>ipcRenderer.invoke('xmax-stop',options),xmaxFrame:data=>ipcRenderer.invoke('xmax-frame',data),
  xmaxConsole:()=>ipcRenderer.invoke('xmax-console'),
  xmaxCloseReady:()=>ipcRenderer.invoke('xmax-close-ready'),
  xmaxDiagnostic:data=>ipcRenderer.invoke('xmax-diagnostic',data),
  onState:callback=>{ipcRenderer.on('state',(_event,data)=>callback(data));}
});
