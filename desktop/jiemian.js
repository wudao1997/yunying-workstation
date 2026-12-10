// 工作台交互：素材选择、设备采集、有界帧提交、状态与输出窗口。
import {XmaxPanel} from './xmaxshezhi.js';
const $=id=>document.getElementById(id), api=window.studio;
const outputMode=new URLSearchParams(location.search).has('output');
let selected='example',running=false,paused=false,waiting=false,stream=null,mode='sample',loading=false,lastDelivery=0;
let hasRuntime=true,cloudStopping=false;
const assets=new Map(),isCloud=()=>$('effect').value==='xmax';
const cloudPanel=outputMode?null:new XmaxPanel(api,{
  stage:text=>{state(text,'云端连接中');$('loading-label').textContent=text;log(text);},
  ready:()=>{loading=false;controls();$('render-empty').hidden=true;state('Xmax实时生成中 · 请检查人物、服装与现场','云端生成中');$('render-badge').textContent='Xmax云端';},
  stats:stats=>{if(stats.fps!=null)$('fps').textContent=stats.fps.toFixed(1)+' FPS';if(stats.rtcMs!=null)$('latency').textContent=Math.round(stats.rtcMs)+' ms';if(stats.width&&stats.height)$('frame-count').textContent=stats.width+' × '+stats.height;},
  failure:text=>{toast(text);log(text);stopCloud().catch(error=>toast(error.message));},
  freeze:data=>{$('generated-image').src=data;$('generated-image').hidden=false;$('xmax-video').hidden=true;$('render-empty').hidden=true;$('render-badge').textContent='最后一帧';},
  message:toast,log,config:()=>controls()
});
async function stopCloud(){
  if(cloudStopping)return;cloudStopping=true;$('stop').disabled=true;state('正在关闭RTC并撤销临时凭据','断开中');
  try{await cloudPanel.stop();running=false;loading=false;paused=false;$('xmax-video').hidden=true;const frozen=!!cloudPanel.engine?.frozenFrame;$('render-empty').hidden=frozen;$('render-badge').textContent=frozen?'已停止 · 最后一帧':'已断开';state(frozen?'云端已断开，保留最后一帧':'云端已断开，可切换人物或引擎','已停止');}
  catch(error){running=true;loading=false;state(error.message,'断开待确认');throw error;}
  finally{cloudStopping=false;controls();}
}
const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
const context=canvas.getContext('2d');
const tiny=document.createElement('canvas');tiny.width=2;tiny.height=2;
const sampleRequest=tiny.toDataURL('image/jpeg');
function toast(text){$('toast').textContent=text;$('toast').hidden=false;setTimeout(()=>$('toast').hidden=true,6000);}
function log(text){const stamp=new Date().toLocaleTimeString('zh-CN',{hour12:false});$('last-log').textContent=text.slice(0,45);$('log-text').textContent=(`${stamp}  ${text}\n`+$('log-text').textContent).slice(0,15000);}
function state(text,pill){$('status').textContent=text;if(pill)$('state-pill').textContent=pill;}
function controls(){for(const id of ['import','mode','device','effect','open-camera'])$(id).disabled=running; $('mode').disabled=running||isCloud();$('start').disabled=running||(!hasRuntime&&!isCloud());$('stop').disabled=!running||cloudStopping;$('pause').disabled=!running||loading||isCloud();$('pause').title=isCloud()?'云端按连接时长计费，请用停止断开连接':'';$('pause').textContent=paused?'继续生成':'暂停生成';$('loading').hidden=!loading;cloudPanel?.setRunning(running);}
function addAsset(asset){if(!assets.size)selected=asset.id;assets.set(asset.id,asset);const button=document.createElement('button');button.className='asset';button.dataset.id=asset.id;const img=document.createElement('img');img.src=asset.data;img.alt=asset.name;const text=document.createElement('span');text.textContent=asset.name;button.append(img,text);button.title=asset.name;button.onclick=()=>{if(running){toast('停止当前生成后再切换人物');return;}selected=asset.id;document.querySelectorAll('.asset').forEach(el=>el.classList.toggle('selected',el===button));};$('assets').append(button);if(asset.id===selected)button.classList.add('selected');$('asset-count').textContent=$('assets').children.length+' 张';}
async function devices(){const list=await navigator.mediaDevices.enumerateDevices();const current=$('device').value;$('device').replaceChildren();list.filter(d=>d.kind==='videoinput').forEach((d,i)=>{const option=document.createElement('option');option.value=d.deviceId;option.textContent=d.label||`摄像头 ${i+1}`;$('device').append(option);});if(!$('device').children.length){const op=document.createElement('option');op.textContent='未检测到摄像头';op.value='';$('device').append(op);}if(current)$('device').value=current;}
async function openCamera(){if(stream)stream.getTracks().forEach(t=>t.stop());const id=$('device').value;stream=await navigator.mediaDevices.getUserMedia({video:{...(id?{deviceId:{exact:id}}:{}),width:{ideal:isCloud()?1920:640},height:{ideal:isCloud()?1080:480},frameRate:{ideal:24,max:30}},audio:false});$('camera').srcObject=stream;await $('camera').play();$('camera').hidden=false;$('original-image').hidden=true;$('camera-empty').hidden=true;$('close-camera').hidden=false;$('camera-name').textContent=stream.getVideoTracks()[0].label;$('input-badge').textContent='实时预览';await devices();mirror();}
function mirror(){$('camera').style.transform=$('mirror').checked?'scaleX(-1)':'none';}
function describeEffect(){
 const effect=$('effect').value,cloud=effect==='xmax';
 $('xmax-settings').hidden=!cloud;$('processing-badge').textContent=cloud?'Xmax云端 · 画面将上传':'本地运行 · 素材不上传';$('processing-badge').classList.toggle('cloud',cloud);
 $('privacy').textContent=cloud?'参考图与摄像头视频将发送到Xmax云端；麦克风不上传':'本地引擎：图片和视频帧仅在这台电脑处理';
 $('engine-location').textContent=cloud?'云端':'本地';$('processing-mode').textContent=cloud?'云端实时处理':'本地处理';$('latency-label').textContent=cloud?'RTC媒体延迟':'单帧处理';$('latency').title=cloud?'RTC估计值，不包含完整AI处理延迟':'';
 $('render-method').textContent=cloud?'云端角色／服装变换':'人脸区域合成';
 $('gpu').textContent=cloud?'Xmax云端算力':'等待模型加载';$('fps').textContent='—';$('latency').textContent='—';
 if(cloud){$('mode').value='camera';}controls();
 const descriptions={
  xmax:['Xmax 实时角色与换装','摄像头驱动参考人物和服装','云端生成，按连接时长计费。背景保持、手部遮挡和服装还原需要实测；停止会断开连接，不支持计费中的普通暂停。RTC延迟不含完整AI处理时间。'],
  neural:['GHOST 神经换脸','保留现场与原服装','本机算法短测约15.8 FPS；脸部身份生成，不更换身体或服装。研究权重有商业限制。'],
  inswapper:['INSwapper 同款模型','Deep-Live-Cam同款核心，独立适配','本机算法短测约17.7 FPS；这是同款模型适配，不是Deep-Live-Cam整套官方程序。只换脸，不替换服装或身体；研究权重有商业限制。'],
  portrait:['FasterLivePortrait','直接调用仓库的头部表情驱动','只驱动参考肖像的头部和表情，不驱动四肢，不是现场整人替换。本机该ONNX路线明显慢于换脸模式。']
 };
 const data=descriptions[effect];document.querySelector('.mode-card strong').textContent=data[0];document.querySelector('.mode-card p').textContent=data[1];document.querySelector('.notice p').textContent=data[2]+' 输出FPS为实际接收速度，单帧处理耗时不等于端到端延迟。';
}
async function pump(){if(outputMode)return;if(running&&!isCloud()&&!paused&&!loading&&!waiting){waiting=true;try{let data=sampleRequest;if(mode==='camera'){if(!stream||$('camera').readyState<2){waiting=false;return;}const video=$('camera');canvas.width=640;canvas.height=Math.round(640*video.videoHeight/video.videoWidth);context.drawImage(video,0,0,canvas.width,canvas.height);data=canvas.toDataURL('image/jpeg',.8);}if(!await api.frame(data))waiting=false;}catch(error){waiting=false;toast(error.message);}}}
api.onState(event=>{
  if(outputMode){if(event.type==='frame'){$('output-image').src='data:image/jpeg;base64,'+event.data;$('output-image').hidden=false;$('output-wait').hidden=true;}if(['reset','error','no-face'].includes(event.type)||(event.type==='stopped'&&!event.holdLastFrame)){$('output-image').hidden=true;$('output-wait').hidden=false;}return;}
  if(event.type==='reset'){$('generated-image').hidden=true;$('render-empty').hidden=false;return;}
  if(event.type==='output-active'){cloudPanel.setOutput(event.active);return;}
  if(event.type==='xmax-expired'){if(isCloud()&&running)stopCloud().catch(error=>toast(error.message));return;}
  if(event.type==='app-closing'){cloudPanel.stop().catch(()=>{}).finally(()=>api.xmaxCloseReady());return;}
  if(event.type==='stage'){$('loading-label').textContent=event.text;state(event.text,'加载中');log(event.text);}
  if(event.type==='ready'){loading=false;$('gpu').textContent=event.gpu;state('模型就绪，正在处理输入画面','生成中');controls();log('本地模型已就绪');}
  if(event.type==='frame'){waiting=false;$('generated-image').src='data:image/jpeg;base64,'+event.data;$('generated-image').hidden=false;$('render-empty').hidden=true;$('render-badge').textContent=paused?'已暂停':'本地生成';$('live-dot').style.background='#3e95ed';$('fps').textContent=event.fps.toFixed(2)+' FPS';$('latency').textContent=Math.round(event.ms)+' ms';$('frame-count').textContent=event.count+' 个生成帧';if(mode==='sample'){$('original-image').src='data:image/jpeg;base64,'+event.original;$('original-image').hidden=false;$('camera').hidden=true;$('camera-empty').hidden=true;$('camera-name').textContent='示例动作视频';$('input-badge').textContent='示例视频';}if(!paused)state('正在生成 · 本地人像驱动','生成中');}
  if(event.type==='frame'){const now=performance.now();if(lastDelivery)$('fps').textContent=(1000/(now-lastDelivery)).toFixed(1)+' FPS';else $('fps').textContent='测量中';lastDelivery=now;$('fps').title='接收画面速度；模型处理速度 '+event.fps.toFixed(1)+' FPS';if(!paused)state($('effect').value==='portrait'?'FasterLivePortrait · 仅驱动头部表情':($('effect').value==='inswapper'?'INSwapper 同款模型 · 不替换服装':'GHOST 神经换脸 · 不替换服装'),'生成中');setTimeout(pump,0);}
  if(event.type==='no-face'){waiting=false;lastDelivery=0;$('generated-image').hidden=true;$('render-empty').hidden=false;state(event.text,'等待人脸');setTimeout(pump,100);}
  if(event.type==='log')log(event.text);
  if(event.type==='error'){log(event.text);toast(event.text);state(event.text,'发生错误');}
  if(event.type==='stopped'){running=false;paused=false;loading=false;waiting=false;controls();state(event.code?'生成已结束，请查看日志定位错误':'生成已停止，可切换人物或输入来源','已停止');$('render-badge').textContent='已停止';$('live-dot').style.background='#a9b8c6';}
});
if(outputMode){document.title='云映 · 直播输出';document.body.classList.add('output');$('output-view').hidden=false;}
else{
 $('import').onclick=async()=>{try{const asset=await api.importImage();if(asset){addAsset(asset);log('已导入人物：'+asset.name);}}catch(error){toast(error.message);}};
 $('open-camera').onclick=async()=>{try{await openCamera();$('mode').value='camera';}catch(error){toast('无法打开摄像头：'+error.message);}};
 $('start').onclick=async()=>{if(running)return;try{
   if(isCloud())cloudPanel.validate();
   mode=isCloud()?'camera':$('mode').value;running=true;paused=false;loading=true;waiting=false;lastDelivery=0;controls();
   $('generated-image').hidden=true;$('render-empty').hidden=false;$('xmax-video').hidden=!isCloud();
   state(isCloud()?'正在准备Xmax实时连接':'正在启动本地引擎','启动中');
   if(mode==='camera'&&!stream)await openCamera();
   if(!running)return;
   if(isCloud()){if(!assets.has(selected))throw Error('请选择参考人物照片');await cloudPanel.start(assets.get(selected),stream);}
   else await api.start({id:selected,mode,effect:$('effect').value});
 }catch(error){running=isCloud()&&cloudPanel.active;loading=false;controls();toast(error.message);state(error.message,running?'断开待确认':'启动失败');}};
 $('stop').onclick=async()=>{try{if(isCloud()){await stopCloud();return;}$('stop').disabled=true;state('正在释放模型资源','停止中');await api.stop();}catch(error){toast(error.message);controls();}};
 $('pause').onclick=()=>{paused=!paused;lastDelivery=0;controls();state(paused?'已暂停提交新帧，当前帧完成后暂停':'继续处理输入画面',paused?'已暂停':'生成中');};
 function releaseCamera(){if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('camera').srcObject=null;$('camera').hidden=true;$('camera-empty').hidden=false;$('camera-name').textContent='摄像头已关闭';$('close-camera').hidden=true;}
 $('close-camera').onclick=async()=>{try{if(running&&mode==='camera'){if(isCloud())await stopCloud();else await api.stop();}releaseCamera();}catch(error){toast(error.message);}};
 $('mode').onchange=()=>{if($('mode').value==='sample'&&stream)releaseCamera();};
 $('device').onchange=async()=>{if(stream){try{await openCamera();}catch(error){toast(error.message);}}};
 $('mirror').onchange=mirror;$('output').onclick=()=>api.output();$('logs').onclick=()=>api.logs();
 $('effect').onchange=()=>{cloudPanel.budget();describeEffect();};describeEffect();cloudPanel.init().catch(error=>toast(error.message));
 window.addEventListener('beforeunload',()=>{if(stream)stream.getTracks().forEach(t=>t.stop());});
 api.bootstrap().then(data=>{if(data.example)addAsset(data.example);for(const asset of data.assets||[])addAsset(asset);$('runtime').textContent=data.runtime?'本地推理环境已找到':'本地推理环境缺失';hasRuntime=data.runtime;controls();}).catch(error=>toast(error.message));
 devices().catch(error=>log(error.message));setInterval(pump,30);
}

