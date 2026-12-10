// Xmax实时引擎：官方SDK上传参考图、传输摄像头流、直接渲染视频；OBS仅开启时输出JPEG。
import {XmaxClient,XmaxConfiguration,RealtimeConfiguration,RealtimeContext,RealtimeVideoFormat,XmaxRealtimeVideoView,VideoContentMode} from '@xmaxai/web-sdk';
import {classifyXmaxError} from './xmaxcuowu.js';
import {freezeVideo} from './dingge.js';

export class XmaxEngine {
  constructor(api,handlers){this.api=api;this.handlers=handlers;this.current=null;this.outputActive=false;}
  async start({model,minutes,reference,stream,prompt,faceRestoration=false,container}){
    if(this.current)throw Error('请先断开上一次Xmax连接');
    const run={cancelled:false,manager:null,view:null,timer:null,frameCallback:null,stage:'prepare'};this.current=run;
    this.frozenFrame=null;
    const policy=event=>{let origin;try{origin=new URL(event.blockedURI).origin;}catch{return;}run.violation={origin,directive:event.effectiveDirective};};
    document.addEventListener?.('securitypolicyviolation',policy);run.removePolicy=()=>document.removeEventListener?.('securitypolicyviolation',policy);
    const check=()=>{if(run.cancelled||this.current!==run)throw Error('本次Xmax启动已取消');};
    const stage=text=>{check();this.handlers.stage(text);};
    try{
      stage('正在获取受限临时凭据');
      const credentials=await this.api.xmaxPrepare({model,minutes});check();
      const client=new XmaxClient(new XmaxConfiguration({apiKey:credentials.temporaryApiKey,environment:credentials.environment}));
      run.manager=client.createRealtimeManager(new RealtimeConfiguration({model}));
      run.view=new XmaxRealtimeVideoView({videoContentMode:VideoContentMode.fit,isInteractionEnabled:false,fadeInDurationMs:0});
      run.view.attach(container);
      run.view.renderStatisticsHandler=stats=>{if(!run.cancelled&&stats)this.handlers.stats({fps:stats.frameRate});};
      await run.manager.setStateListener(snapshot=>{
        if(run.cancelled)return;
        const value=snapshot.connectionState;
        if(snapshot.reason?.kind==='failure'){this.handlers.failure('Xmax连接中断，请停止后检查网络、余额或控制台');return;}
        if(value==='Generating'){run.generated=true;clearTimeout(run.timer);this.handlers.ready();this.captureOutput(run);}
        else if(value==='Connecting'||value==='Connected'||value==='Starting')this.handlers.stage({Connecting:'正在建立云端连接',Connected:'云端已连接，准备生成',Starting:'等待实时生成画面'}[value]);
      });check();
      await run.manager.setDownlinkVideoStatisticsListener(stats=>{if(!run.cancelled&&stats)this.handlers.stats({rtcMs:stats.endToEndDelayMs,width:stats.width,height:stats.height});});check();
      stage('正在上传所选参考人物图片');
      run.stage='upload';
      const blob=await (await fetch(reference.data)).blob();check();
      const uploaded=await client.createStorageService().uploadImage({data:blob,fileName:reference.name,contentType:blob.type});check();
      run.referencePath=uploaded.url;
      const track=stream.getVideoTracks()[0];
      if(!track||track.readyState!=='live')throw Error('摄像头已关闭，请重新开启');
      const ended=()=>{if(!run.cancelled)this.handlers.failure('摄像头已断开，正在关闭云端连接');};
      track.addEventListener('ended',ended,{once:true});run.removeEnded=()=>track.removeEventListener('ended',ended);
      const settings=track.getSettings();
      const local=await run.manager.createExternalVideoStream({videoTrack:track,videoFormat:new RealtimeVideoFormat({width:settings.width||1280,height:settings.height||720,fps:Math.min(settings.frameRate||24,24)})});check();
      run.localStream=local;
      stage('正在发送摄像头画面，等待首帧');
      run.stage='connect';
      run.timer=setTimeout(()=>this.handlers.failure('90秒内未收到生成画面，已请求断开；请检查网络及账号权限'),90000);
      const remote=await run.manager.startGeneration({localStream:local,context:new RealtimeContext({prompt,referencePath:uploaded.url}),faceRestoration});check();
      run.view.track=remote.videoTrack;
    }catch(error){
      if(run.cancelled)return;
      try{await this.stop();}catch(closeError){throw Error(closeError.message);}
      const detail=classifyXmaxError(error,run.stage,run.violation);
      await this.api.xmaxDiagnostic?.(detail.diagnostic).catch(()=>{});
      if(error.code)throw Error(detail.text);
      throw error;
    }
  }
  async updateTransformation({prompt,faceRestoration}){
    const run=this.current;
    if(!run||run.cancelled||!run.generated)throw Error('请等待Xmax开始生成后再切换');
    if(run.updating)throw Error('正在切换，请稍候');
    run.updating=true;
    try{
      // SDK对活动任务执行change_condition；不重新签发密钥、不重新上传参考图，也不重置计时。
      await run.manager.startGeneration({localStream:run.localStream,context:new RealtimeContext({prompt,referencePath:run.referencePath}),faceRestoration,restart:false});
      return !run.cancelled&&this.current===run;
    }catch(error){
      if(run.cancelled)return false;
      const detail=classifyXmaxError(error,'switch',run.violation);
      await this.api.xmaxDiagnostic?.(detail.diagnostic).catch(()=>{});
      this.handlers.failure('变换方式更新失败，正在断开连接，请检查日志后重试');
      throw Error(detail.text);
    }finally{run.updating=false;}
  }
  captureOutput(run){
    if(run.capturing)return;run.capturing=true;
    const video=run.view.videoElement,canvas=document.createElement('canvas'),context=canvas.getContext('2d');
    let last=0,pending=false;
    const frame=now=>{
      if(run.cancelled)return;
      if(this.outputActive&&!pending&&now-last>=1000/15&&video.readyState>=2&&video.videoWidth){
        last=now;canvas.width=Math.min(1280,video.videoWidth);canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth);
        try{context.drawImage(video,0,0,canvas.width,canvas.height);pending=true;
          this.api.xmaxFrame(canvas.toDataURL('image/jpeg',.86)).catch(()=>{}).finally(()=>{pending=false;});
        }catch{/* 未就绪的帧不重排队，不影响实时主预览。 */}
      }
      run.frameCallback=video.requestVideoFrameCallback(frame);
    };
    if(video.requestVideoFrameCallback)run.frameCallback=video.requestVideoFrameCallback(frame);
  }
  async stop(){
    if(this.stopping)return this.stopping;
    this.stopping=this.closeSession();
    try{await this.stopping;}finally{this.stopping=null;}
  }
  async closeSession(){
    const run=this.current;
    let finalDelivery;
    if(run){
      if(!run.cancelled&&run.generated){this.frozenFrame=freezeVideo(run.view?.videoElement);if(this.frozenFrame){this.handlers.freeze?.(this.frozenFrame);finalDelivery=this.api.xmaxFrame(this.frozenFrame).catch(()=>false);}}
      run.cancelled=true;clearTimeout(run.timer);run.removeEnded?.();run.removePolicy?.();
      if(run.frameCallback!=null)run.view?.videoElement.cancelVideoFrameCallback(run.frameCallback);
      if(run.view){run.view.track=undefined;run.view.detach();}}
    // SDK close释放RTC；主进程撤销凭据，任一失败都保留重试入口，不显示“已断开”。
    const results=[];
    await finalDelivery;
    // 先关闭会话，再撤销凭据，避免DELETE会话时临时密钥已失效。
    try{await run?.manager?.close();results.push({status:'fulfilled'});}catch{results.push({status:'rejected'});}
    try{await this.api.xmaxStop({holdLastFrame:!!this.frozenFrame});results.push({status:'fulfilled'});}catch{results.push({status:'rejected'});}
    if(results.some(result=>result.status==='rejected'))throw Error('断开尚未全部确认，请再次点击停止，并在Xmax控制台核对连接');
    this.current=null;
  }
}
