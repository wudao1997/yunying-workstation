// 真实SDK浏览器上传链路测试：仅使用假STS和内存XHR，不接触账号、照片或远端服务。
const {app,BrowserWindow,safeStorage}=require('electron'),{build}=require('esbuild');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {serveDesktop}=require('../desktop/benfuwu.cjs');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'reports/xmax/upload-probe');fs.mkdirSync(folder,{recursive:true});
const live=process.argv.includes('--live');
const {XmaxAccount}=require('../desktop/xmaxzhanghu.cjs');
app.setPath('userData',live?path.join(root,'user_data/electron'):path.join(folder,'electron'));
app.whenReady().then(async()=>{
  await build({stdin:{contents:"export {XmaxClient,XmaxConfiguration} from '@xmaxai/web-sdk'",resolveDir:root},alias:require('./dabaoxmax.cjs').sdkAlias,outdir:path.join(folder,'vendor'),entryNames:'probe',bundle:true,splitting:true,format:'esm',platform:'browser',target:'chrome140',minify:true});
  const csp=fs.readFileSync(path.join(root,'desktop/gongzuotai.html'),'utf8').match(/<meta http-equiv="Content-Security-Policy"[^>]*>/)[0];
  fs.writeFileSync(path.join(folder,'gongzuotai.html'),'<!doctype html><meta charset="UTF-8">'+csp+'<title>上传验证</title>');
  const server=await serveDesktop(folder),win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,partition:'upload-probe'}});
  if(!live)win.webContents.session.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith('http://127.0.0.1:')}));
  await win.loadURL(server.url);
  const account=live?new XmaxAccount(root,safeStorage):null;
  if(live){const c=await account.prepare({model:'x2.1',minutes:5});await win.webContents.executeJavaScript('window.probeAuth='+JSON.stringify(c));}
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const calls=[];
    const csp=[];document.addEventListener('securitypolicyviolation',event=>{let host;try{host=new URL(event.blockedURI).host;}catch{host=event.blockedURI;}csp.push({directive:event.effectiveDirective,host});});
    if(!window.probeAuth){
    window.fetch=async url=>{calls.push('sts');if(!String(url).endsWith('/cos/sts'))throw Error('Unexpected fetch');return new Response(JSON.stringify({success:true,code:200,data:{bucket:'test-1300000000',region:'ap-guangzhou',prefix:'test/',credentials:{accessKeyId:'testid',secretAccessKey:'testsecret',sessionToken:'testtoken'}}}),{status:200,headers:{'Content-Type':'application/json'}});};
    window.XMLHttpRequest=class {constructor(){this.upload={};this.status=200;this.response='';this.statusText='OK';}open(){calls.push('put');}setRequestHeader(){}getAllResponseHeaders(){return 'etag: testetag\\r\\n';}send(){setTimeout(()=>this.onload(),0);}abort(){}};
    }
    try{const {XmaxClient,XmaxConfiguration}=await import('./vendor/probe.js');const storage=new XmaxClient(new XmaxConfiguration({apiKey:window.probeAuth?.temporaryApiKey||'tk-test-only',environment:window.probeAuth?.environment||'china'})).createStorageService();
      const bytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
      const value=await Promise.race([storage.uploadImage({data:new Blob([bytes],{type:'image/png'}),fileName:'yunying-upload-check.png',contentType:'image/png'}),new Promise((_,reject)=>setTimeout(()=>reject(Error('Probe timeout')),30000))]);return {passed:true,calls,csp,host:new URL(value.url).host};}
    catch(error){return {passed:false,calls,csp,code:error.code,message:String(error.message).replace(/https?:[^ ]+/g,'[url]').replace(/(?:uk-|tk-)[A-Za-z0-9_-]+/g,'[redacted]')};}
  })()`);
  if(account){try{await account.stop();result.credentialsRevoked=true;}catch{result.credentialsRevoked=false;}}
  result.live=live;result.generationCalls=0;
  fs.writeFileSync(path.join(root,'reports/xmax/shangchuan.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
  server.close();win.destroy();app.exit(result.passed?0:1);
}).catch(error=>{console.error(error);app.exit(1);});

