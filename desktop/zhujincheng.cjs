// 桌面主进程：受控素材导入、模型子进程、日志与独立输出窗口。
const { app, BrowserWindow, ipcMain, dialog, shell, session, safeStorage } = require('electron');
const { XmaxAccount } = require('./xmaxzhanghu.cjs');
const { serveDesktop } = require('./benfuwu.cjs');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');
let root = path.resolve(__dirname, '..');
for (let p = root, i = 0; i < 7; p = path.dirname(p), i++) {
  if (fs.existsSync(path.join(p, 'scripts', 'gongzuojincheng.py'))) { root = p; break; }
}
let main, output, worker, closing = false, ready = false, busy = false, source, lastFrame;
const browserData=path.join(root,'user_data','electron');fs.mkdirSync(browserData,{recursive:true});app.setPath('userData',browserData);
let desktopServer, cloud, rendererDrained;
const imported = new Map();
const reportDir = path.join(root, 'reports', 'gongzuotai');
fs.mkdirSync(reportDir, { recursive: true });
const logFile = path.join(reportDir, `${new Date().toISOString().slice(0,10)}.jsonl`);
function emit(event) {
  if(event.type==='frame') lastFrame=event;
  if(['error','no-face','reset'].includes(event.type))lastFrame=null;
  if(event.type==='stopped')event.holdLastFrame=!!lastFrame;
  for (const win of [main, output]) if (win && !win.isDestroyed()) win.webContents.send('state', event);
  if (event.type !== 'frame') fs.appendFileSync(logFile, JSON.stringify({time:new Date().toISOString(), ...event})+'\n');
}
function imageData(file) {
  const ext = path.extname(file).toLowerCase();
  if (!['.png','.jpg','.jpeg','.webp'].includes(ext)) throw Error('请选择 JPG、PNG 或 WebP 图片');
  if (fs.statSync(file).size > 20*1024*1024) throw Error('图片不能超过20MB');
  return `data:image/${ext==='.jpg'||ext==='.jpeg'?'jpeg':ext.slice(1)};base64,${fs.readFileSync(file).toString('base64')}`;
}
function launchWindow(isOutput=false) {
  const win = new BrowserWindow({width:isOutput?720:1440,height:isOutput?760:920,
    minWidth:isOutput?320:1050,minHeight:640, backgroundColor:'#eaf5ff',
    title:isOutput?'云映 · 直播输出':'云映 · 本地人物工作台',autoHideMenuBar:true,
    webPreferences:{preload:path.join(__dirname,'anquanqiao.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.loadURL(desktopServer.url+(isOutput?'?output=1':''));
  if(isOutput)win.webContents.on('did-finish-load',()=>{if(lastFrame)win.webContents.send('state',lastFrame);});
  return win;
}
async function stop() {
  if(cloud?.active)await cloud.stop();
  const child = worker;
  ready = false; busy = false;
  if (!child) return;
  await new Promise(resolve=>{
    const timer = setTimeout(()=>{ child.kill(); resolve(); },8000);
    child.once('close',()=>{clearTimeout(timer);resolve();});
    if (child.stdin.writable) child.stdin.write(JSON.stringify({type:'stop'})+'\n');
  });
  if(worker===child) worker=null;
}
ipcMain.handle('bootstrap',()=>{
  const file = path.join(root,'third_party/FasterLivePortrait/assets/examples/source/s12.jpg');
  const id = 'example'; const example=fs.existsSync(file)?{id,name:'示例人物',data:imageData(file)}:null;if(example)imported.set(id,file);
  const assetDir=path.join(root,'user_data','renwu');fs.mkdirSync(assetDir,{recursive:true});
  const assets=[];
  for(const name of fs.readdirSync(assetDir)){try{const full=path.join(assetDir,name);const key='saved-'+name;imported.set(key,full);assets.push({id:key,name:name.slice(37),data:imageData(full)});}catch{}}
  return {version:app.getVersion(),example,assets,runtime:fs.existsSync(path.join(root,'.venv/Scripts/python.exe'))};
});
ipcMain.handle('import',async()=>{
  const picked = await dialog.showOpenDialog(main,{title:'导入人物图片',properties:['openFile'],filters:[{name:'人物照片',extensions:['jpg','jpeg','png','webp']}]});
  if(picked.canceled) return null;
  const file=picked.filePaths[0], data=imageData(file), id=require('crypto').randomUUID();
  const destination=path.join(root,'user_data','renwu',id+'-'+path.basename(file));
  fs.copyFileSync(file,destination); imported.set(id,destination); return {id,name:path.basename(file),data};
});
ipcMain.handle('start',async(_event, options)=>{
  if(worker||cloud?.active) throw Error('请先停止当前生成');
  if(!options || !imported.has(options.id) || !['sample','camera'].includes(options.mode)||!['neural','inswapper','portrait'].includes(options.effect)) throw Error('无效的人物、模式或输入来源');
  source=imported.get(options.id); ready=false; busy=false;
  emit({type:'reset'});
  const python=path.join(root,'.venv/Scripts/python.exe');
  if(!fs.existsSync(python)) throw Error('本地推理环境缺失，请检查安装目录');
  const child=spawn(python,[path.join(root,'scripts/gongzuojincheng.py'),'--source',source,'--mode',options.mode,'--effect',options.effect],{
    cwd:root,windowsHide:true,env:{...process.env,PYTHONIOENCODING:'utf-8',PYTHONUNBUFFERED:'1'}});
  worker=child;
  readline.createInterface({input:child.stdout}).on('line',line=>{
    try { const event=JSON.parse(line); if(event.type==='ready')ready=true;
      if(event.type==='frame'||event.type==='no-face')busy=false; emit(event);
    } catch { emit({type:'log',text:line.slice(0,1000)}); }
  });
  let pending='';
  child.stderr.on('data',data=>{pending+=data.toString().replace(/\0/g,''); if(pending.length>3000||pending.includes('\n')){
    emit({type:'log',text:pending.slice(-3000)});pending='';}});
  child.on('error',error=>emit({type:'error',text:error.message}));
  child.on('close',code=>{if(worker===child){worker=null;ready=false;busy=false;} emit({type:'stopped',code});});
  return true;
});
ipcMain.handle('frame',(_event,data)=>{
  if(!worker||!ready||busy)return false;
  if(typeof data!=='string'||data.length>2*1024*1024||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data))throw Error('摄像头帧格式无效');
  busy=true;worker.stdin.write(JSON.stringify({type:'frame',data:data.split(',')[1]})+'\n');return true;
});
ipcMain.handle('stop',stop);
ipcMain.handle('output',()=>{if(!output||output.isDestroyed()){
  output=launchWindow(true);output.on('closed',()=>{main?.webContents.send('state',{type:'output-active',active:false});});
}else output.focus();main?.webContents.send('state',{type:'output-active',active:true});return true;});
ipcMain.handle('logs',()=>shell.openPath(reportDir));
// 云端IPC仅供主工作台使用；不接受任意URL或输出窗口请求凭据。
function cloudHandle(name,handler){ipcMain.handle(name,(event,...args)=>{if(event.sender!==main?.webContents)throw Error('请求来源无效');return handler(...args);});}
cloudHandle('xmax-status',()=>cloud.status());
cloudHandle('xmax-diagnostic',data=>{
  const clean={};
  for(const name of ['stage','code','kind','directive'])if(typeof data?.[name]==='string'&&/^[a-zA-Z0-9_-]{1,60}$/.test(data[name]))clean[name]=data[name];
  if(Number.isInteger(data?.httpStatus))clean.httpStatus=data.httpStatus;
  if(typeof data?.blockedOrigin==='string')try{const url=new URL(data.blockedOrigin);if(['http:','https:','wss:'].includes(url.protocol))clean.blockedOrigin=url.origin;}catch{}
  emit({type:'log',text:'Xmax诊断 '+JSON.stringify(clean)});return true;
});
cloudHandle('xmax-save',options=>cloud.save(options));
cloudHandle('xmax-forget',()=>cloud.forget());
cloudHandle('xmax-prepare',options=>{if(worker)throw Error('请先停止本地引擎');emit({type:'reset'});return cloud.prepare(options);});
cloudHandle('xmax-stop',async options=>{await cloud.stop();if(!options?.holdLastFrame)lastFrame=null;if(output&&!output.isDestroyed())output.webContents.send('state',{type:'stopped',holdLastFrame:!!lastFrame});return true;});
cloudHandle('xmax-frame',data=>{
  if(!cloud.active||typeof data!=='string'||data.length>2*1024*1024||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data))return false;
  lastFrame={type:'frame',data:data.split(',')[1]};
  if(output&&!output.isDestroyed())output.webContents.send('state',lastFrame);return true;
});
cloudHandle('xmax-console',()=>shell.openExternal('https://platform.xmaxai.com/api-keys'));
cloudHandle('xmax-close-ready',()=>{rendererDrained?.();return true;});
app.whenReady().then(async()=>{
  desktopServer=await serveDesktop(__dirname);
  cloud=new XmaxAccount(root,safeStorage,fetch,event=>main?.webContents.send('state',event));
  session.defaultSession.setPermissionRequestHandler((contents,permission,callback)=>callback(permission==='media'&&contents===main?.webContents));
  main=launchWindow();
  main.webContents.on('render-process-gone',()=>{cloud.stop().catch(error=>dialog.showErrorBox('Xmax断开待确认',error.message));});
  main.on('close',async event=>{if(!closing){event.preventDefault();closing=true;
    if(cloud.active)await new Promise(resolve=>{const timer=setTimeout(resolve,8000);rendererDrained=()=>{clearTimeout(timer);resolve();};main.webContents.send('state',{type:'app-closing'});});
    try{await stop();}catch(error){await dialog.showMessageBox(main,{type:'warning',message:error.message,detail:'请到官方控制台确认连接已结束，避免继续计费。'});}
    desktopServer.close();app.quit();}});
});
app.on('window-all-closed',()=>app.quit());
