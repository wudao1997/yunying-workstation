// 引擎生命周期模拟测试：参考图上传、条件传递、启动取消、错误清理和关闭顺序；不代表云端实测。
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {build}=require('esbuild');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'reports/xmax');fs.mkdirSync(folder,{recursive:true});
const fakeSDK=`
export class XmaxConfiguration {constructor(o){Object.assign(this,o)}}
export class RealtimeConfiguration {constructor(o){Object.assign(this,o)}}
export class RealtimeContext {constructor(o){Object.assign(this,o)}}
export class RealtimeVideoFormat {constructor(o){Object.assign(this,o)}}
export const VideoContentMode={fit:'fit'};
export class XmaxRealtimeVideoView {
  constructor(){this.videoElement=globalThis.fixture.video||{};this.element={};}
  attach(){globalThis.fixture.events.push('view');}
  detach(){globalThis.fixture.events.push('detach');}
  set track(value){if(value)globalThis.fixture.manager.listener({connectionState:'Generating'});}
}
export class XmaxClient {
  constructor(options){globalThis.fixture.events.push('client');globalThis.fixture.credentials=options;}
  createRealtimeManager(options){globalThis.fixture.model=options.model;return globalThis.fixture.manager;}
  createStorageService(){return {uploadImage:async options=>{globalThis.fixture.events.push('upload');globalThis.fixture.upload=options;if(globalThis.fixture.uploadError)throw Object.assign(Error('sensitive-response'),{code:'UPLOAD_ERROR'});return {url:'https://test.invalid/reference.png'};}};}
}`;
async function main(){
  const output=path.join(folder,'moniyinqing.cjs');
  await build({entryPoints:[path.join(root,'desktop/xmaxyinqing.js')],bundle:true,format:'cjs',platform:'node',outfile:output,plugins:[{name:'mock-sdk',setup(b){b.onResolve({filter:/^@xmaxai\/web-sdk$/},()=>({path:'mock',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:fakeSDK,loader:'js'}));}}]});
  const {XmaxEngine}=require(output);
  global.document={createElement:()=>({getContext:()=>({drawImage:()=>{}}),toDataURL:()=> 'data:image/jpeg;base64,dGVzdA=='})};
  function fixture(){const f={events:[],ready:0};global.fixture=f;
    f.manager={setStateListener:async fn=>{f.manager.listener=fn;},setDownlinkVideoStatisticsListener:async()=>{},createExternalVideoStream:async options=>{f.events.push('source');f.source=options;return {id:'local'};},startGeneration:async options=>{f.context=options.context;f.lastOptions=options;f.events.push('generate');if(f.updateDeferred&&options.restart===false)await f.updateDeferred;return {videoTrack:{id:'remote'}};},close:async()=>{f.events.push('close');if(f.closeError)throw Error('close failed');}};
    f.api={xmaxPrepare:async()=>{f.events.push('prepare');return {temporaryApiKey:'tk-test',environment:'china'};},xmaxStop:async options=>{f.events.push('revoke');f.stopOptions=options;},xmaxFrame:async data=>{f.deliveredFrame=data;f.events.push('final-frame');return true;}};
    f.engine=new XmaxEngine(f.api,{stage:()=>{},ready:()=>f.ready++,stats:()=>{},failure:()=>{},freeze:data=>{f.frozen=data;f.events.push('freeze');}});
    f.options={model:'x2.1',minutes:5,reference:{name:'reference.png',data:'data:image/png;base64,aGVsbG8='},stream:{getVideoTracks:()=>[{readyState:'live',addEventListener(){},removeEventListener(){},getSettings:()=>({width:1920,height:1080,frameRate:24})}]},prompt:'视频中角色替换成参考图中角色，保持原视频背景不变',container:{}};return f;}
  const checks=[];
  const conditionsFile=path.join(folder,'conditions.cjs');await build({entryPoints:[path.join(root,'desktop/bianhuanfangshi.js')],outfile:conditionsFile,bundle:true,platform:'node',format:'cjs'});
  const {transformation}=require(conditionsFile);
  {
    const f=fixture();await f.engine.start({...f.options,...transformation('character')});
    await f.engine.updateTransformation(transformation('clothing'));
    assert.equal(f.lastOptions.faceRestoration,true);assert.equal(f.lastOptions.restart,false);assert.ok(f.context.prompt.includes('头部'));assert.equal(f.context.referencePath,'https://test.invalid/reference.png');
    await f.engine.updateTransformation(transformation('character'));assert.equal(f.lastOptions.faceRestoration,false);
    for(const event of ['prepare','upload','source'])assert.equal(f.events.filter(e=>e===event).length,1);
    await f.engine.stop();checks.push('同会话双向切换，不重传照片或签发密钥，换装恢复原脸');
  }
  {
    const f=fixture();f.video={readyState:2,videoWidth:1920,videoHeight:1080};await f.engine.start(f.options);await f.engine.stop();
    assert.ok(f.frozen.startsWith('data:image/jpeg'));assert.equal(f.deliveredFrame,f.frozen);assert.equal(f.stopOptions.holdLastFrame,true);assert.ok(f.events.indexOf('freeze')<f.events.indexOf('close'));assert.ok(f.events.indexOf('final-frame')<f.events.indexOf('revoke'));checks.push('停止前定格并发送最终输出帧，随后关闭和撤销');
  }
  {
    const f=fixture();await f.engine.start(f.options);let release;f.updateDeferred=new Promise(resolve=>{release=resolve;});const pending=f.engine.updateTransformation(transformation('clothing'));
    await assert.rejects(f.engine.updateTransformation(transformation('character')),/正在切换/);await f.engine.stop();release();assert.equal(await pending,false);checks.push('切换防重入，停止后迟到响应不恢复会话');
  }
  {
    const errorModule=path.join(folder,'cuowu.cjs');await build({entryPoints:[path.join(root,'desktop/xmaxcuowu.js')],outfile:errorModule,bundle:true,platform:'node',format:'cjs'});
    const {classifyXmaxError}=require(errorModule);
    const result=classifyXmaxError({code:'UPLOAD_ERROR',message:'uk-secret-do-not-log https://test.invalid/?token=secret'},'upload',{origin:'http://test.myqcloud.com',directive:'connect-src'});
    assert.equal(result.diagnostic.kind,'SECURITY_POLICY');assert.ok(!JSON.stringify(result).includes('secret'));checks.push('上传策略错误分类与正文脱敏');
  }
  {
    const f=fixture();await f.engine.start(f.options);assert.equal(f.ready,1);assert.equal(f.model,'x2.1');assert.equal(f.upload.fileName,'reference.png');assert.equal(f.context.referencePath,'https://test.invalid/reference.png');assert.equal(f.context.prompt,f.options.prompt);assert.equal(f.source.videoFormat.fps,24);assert.equal(f.credentials.apiKey,'tk-test');await f.engine.stop();assert.ok(f.events.lastIndexOf('close')<f.events.lastIndexOf('revoke'));assert.equal(f.engine.current,null);checks.push('上传/摄像头/参考图条件传递与关闭顺序');
  }
  {
    const f=fixture();let release;f.api.xmaxPrepare=()=>new Promise(resolve=>{release=resolve;});const pending=f.engine.start(f.options);await f.engine.stop();release({temporaryApiKey:'tk-late',environment:'china'});await pending;assert.equal(f.events.includes('client'),false);assert.equal(f.ready,0);checks.push('临时凭据返回前取消，不继续上传或连接');
  }
  {
    const f=fixture();f.uploadError=true;await assert.rejects(f.engine.start(f.options),error=>error.message.includes('UPLOAD_ERROR')&&!error.message.includes('sensitive'));assert.equal(f.engine.current,null);assert.ok(f.events.includes('revoke'));checks.push('上传失败清理与错误脱敏');
  }
  {
    const f=fixture();await f.engine.start(f.options);f.closeError=true;await assert.rejects(f.engine.stop(),/未全部确认/);assert.ok(f.engine.current);f.closeError=false;await f.engine.stop();assert.equal(f.engine.current,null);checks.push('关闭失败保留重试');
  }
  fs.writeFileSync(path.join(folder,'yinqing.json'),JSON.stringify({passed:true,kind:'mock lifecycle only',checks,paidCalls:0},null,2));console.log(JSON.stringify({passed:true,checks}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
