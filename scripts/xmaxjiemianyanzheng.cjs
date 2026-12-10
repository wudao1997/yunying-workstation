// 使用真实Electron与打包SDK检查界面、无凭据拦截、模块加载和纯净输出；不调用云端生成。
const {app,BrowserWindow,safeStorage}=require('electron');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),report=path.join(root,'reports/xmax');fs.mkdirSync(report,{recursive:true});
const failures=[];app.commandLine.appendSwitch('disable-features','HardwareMediaKeyHandling');
const packaged=process.argv.includes('--packaged');
const liveControls=process.argv.includes('--live-controls');
if(liveControls){
  // 仅此测试进程替换账号网络层；绝不建立真实云端会话或改写保存的账号。
  const {XmaxAccount}=require('../desktop/xmaxzhanghu.cjs');let active=false;
  XmaxAccount.prototype.status=()=>({configured:true,environment:'china',encryptionAvailable:true});
  XmaxAccount.prototype.prepare=async()=>{active=true;return {temporaryApiKey:'tk-test-only',environment:'china'};};
  XmaxAccount.prototype.stop=async()=>{active=false;};
  Object.defineProperty(XmaxAccount.prototype,'active',{get:()=>active});
}
require(packaged?'../release/云映工作台/resources/app/desktop/zhujincheng.cjs':'../desktop/zhujincheng.cjs');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
  await app.whenReady();let win;
  for(let i=0;i<80;i++){win=BrowserWindow.getAllWindows().find(w=>!w.isDestroyed());if(win&&!win.webContents.isLoading()&&await win.webContents.executeJavaScript('!!document.getElementById("effect")').catch(()=>false))break;await delay(100);}
  win.webContents.on('console-message',(_event,...args)=>{const info=args[0];if(info?.level==='error')failures.push(info.message);});
  win.webContents.on('render-process-gone',(_event,info)=>failures.push(info.reason));
  await delay(800);
  const cryptoProbe='yunying-smoke-only-no-secret';
  assert.equal(safeStorage.decryptString(safeStorage.encryptString(cryptoProbe)),cryptoProbe);
  // 在无账号测试中禁止全部外部请求，防止第三方RTC初始化遥测误出网。
  win.webContents.session.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith('http://127.0.0.1:')&&!details.url.startsWith('data:')&&!details.url.startsWith('blob:')}));
  const vendor=path.join(root,packaged?'release/云映工作台/resources/app/desktop/vendor':'desktop/vendor');
  const chunks=fs.readdirSync(vendor).filter(name=>name.endsWith('.js'));
  const imports=await win.webContents.executeJavaScript(`Promise.all(${JSON.stringify(chunks)}.map(async name=>{try{await import('./vendor/'+name);return {name,passed:true};}catch(error){return {name,passed:false,error:error.message};}}))`);
  assert.ok(imports.every(result=>result.passed),JSON.stringify(imports));
  const check=await win.webContents.executeJavaScript(`(async()=>{
    const el=id=>document.getElementById(id);el('effect').value='xmax';el('effect').dispatchEvent(new Event('change'));
    const sdk=await import('./vendor/xmaxyinqing.js');
    const status=await window.studio.xmaxStatus();
    if(!status.configured){el('start').click();await new Promise(r=>setTimeout(r,100));}
    return {secure:isSecureContext,cloudVisible:!el('xmax-settings').hidden,mode:el('mode').value,modeLocked:el('mode').disabled,pauseDisabled:el('pause').disabled,badge:el('processing-badge').textContent,sdk:typeof sdk.XmaxEngine,noKeyBlocked:status.configured?null:el('status').textContent.includes('配置'),budget:el('xmax-budget').textContent,assets:el('assets').children.length,overflow:document.documentElement.scrollWidth>innerWidth};
  })()`);
  assert.equal(check.secure,true);assert.equal(check.cloudVisible,true);assert.equal(check.mode,'camera');assert.equal(check.modeLocked,true);assert.equal(check.pauseDisabled,true);assert.equal(check.sdk,'function');assert.ok(check.assets>0);assert.equal(check.overflow,false);if(check.noKeyBlocked!==null)assert.equal(check.noKeyBlocked,true);
  fs.writeFileSync(path.join(report,'jiemian.png'),(await win.webContents.capturePage()).toPNG());
  await win.webContents.executeJavaScript('window.studio.output()');await delay(800);
  const output=BrowserWindow.getAllWindows().find(w=>w!==win);assert.ok(output);assert.equal(await output.webContents.executeJavaScript('document.body.classList.contains("output")'),true);
  let interactive;
  if(liveControls){
    interactive=await win.webContents.executeJavaScript(`(async()=>{
      const el=id=>document.getElementById(id),{XmaxPanel}=await import('./xmaxshezhi.js');
      const messages=[],changed=[];const panel=new XmaxPanel({xmaxStatus:async()=>({configured:true,environment:'china'})},{message:t=>messages.push(t),log:()=>{}});
      await panel.init();panel.engine={updateTransformation:async condition=>{changed.push(condition);return true;}};panel.active=true;panel.generating=true;panel.setRunning(true);
      const taskEnabled=!el('xmax-task').disabled,modelLocked=el('xmax-model').disabled;
      el('xmax-task').value='clothing';await panel.switchTask();const restore=changed[0].faceRestoration;
      el('xmax-task').value='character';await panel.switchTask();const replace=changed[1].faceRestoration===false;
      panel.setRunning(false);
      const {XmaxEngine}=await import('./vendor/xmaxyinqing.js');
      const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;const ctx=canvas.getContext('2d');ctx.fillStyle='#2675e6';ctx.fillRect(0,0,320,180);
      const stream=canvas.captureStream(24),video=document.createElement('video');video.muted=true;video.srcObject=stream;await video.play();
      await new Promise(resolve=>setTimeout(resolve,100));
      await window.studio.xmaxPrepare({model:'x2.1',minutes:5});
      const engine=new XmaxEngine(window.studio,{freeze:data=>{el('generated-image').src=data;el('generated-image').hidden=false;el('render-empty').hidden=true;}});
      engine.current={generated:true,cancelled:false,view:{videoElement:video,detach(){}},manager:{close:async()=>{}}};await engine.stop();
      stream.getTracks().forEach(track=>track.stop());
      return {taskEnabled,modelLocked,restore,replace,messages,frozen:!!engine.frozenFrame,previewHeld:!el('generated-image').hidden};
    })()`);
    for(const key of ['taskEnabled','modelLocked','restore','replace','frozen','previewHeld'])assert.equal(interactive[key],true,key);
    assert.equal(interactive.messages.length,0);await delay(100);
    const held=await output.webContents.executeJavaScript('!document.getElementById("output-image").hidden');assert.equal(held,true);
    output.close();await delay(100);await win.webContents.executeJavaScript('window.studio.output()');await delay(600);
    const reopened=BrowserWindow.getAllWindows().find(w=>w!==win);assert.equal(await reopened.webContents.executeJavaScript('!document.getElementById("output-image").hidden'),true);
    interactive.outputHeld=true;interactive.reopenedHeld=true;
  }
  const sdkCheck=await win.webContents.executeJavaScript(`(async()=>{const m=await import('./vendor/xmaxyinqing.js');return typeof m.XmaxEngine.prototype.stop})()`);assert.equal(sdkCheck,'function');
  await win.webContents.executeJavaScript(`document.getElementById('effect').value='inswapper';document.getElementById('effect').dispatchEvent(new Event('change'))`);
  assert.equal(await win.webContents.executeJavaScript('document.getElementById("xmax-settings").hidden'),true);
  fs.writeFileSync(path.join(report,'jiemian.json'),JSON.stringify({passed:true,packaged,check,interactive,imports,failures,paidCalls:0},null,2));assert.equal(failures.length,0);
  console.log(JSON.stringify({passed:true,...check,paidCalls:0}));app.exit(0);
})().catch(error=>{console.error(error);fs.writeFileSync(path.join(report,'jiemian-error.txt'),error.stack);app.exit(1);});
