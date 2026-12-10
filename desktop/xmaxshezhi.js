// 云端设置界面：凭据保存、模型/任务/预算选择、会话计时；与本地模型交互分开维护。
const $=id=>document.getElementById(id);
import {transformation} from './bianhuanfangshi.js';
export class XmaxPanel {
  constructor(api,handlers){this.api=api;this.handlers=handlers;this.configured=false;this.engine=null;this.timer=null;this.outputActive=false;this.active=false;this.revision=0;this.generating=false;this.switching=false;this.appliedTask='character';}
  async init(){
    this.updateAccount(await this.api.xmaxStatus());
    $('xmax-save').onclick=async()=>{const key=$('xmax-key').value;try{
      $('xmax-save').disabled=true;this.updateAccount(await this.api.xmaxSave({key,environment:$('xmax-environment').value}));this.handlers.log('Xmax账号已在本机加密保存');
    }catch(error){this.handlers.message(error.message);}finally{$('xmax-key').value='';$('xmax-save').disabled=false;}};
    $('xmax-forget').onclick=async()=>{try{this.updateAccount(await this.api.xmaxForget());$('xmax-key').value='';}catch(error){this.handlers.message(error.message);}};
    $('xmax-console').onclick=()=>this.api.xmaxConsole();
    $('xmax-task').onchange=()=>this.switchTask();
    for(const id of ['xmax-model','xmax-minutes','xmax-environment'])$(id).addEventListener('change',()=>this.budget());
    this.budget();
  }
  updateAccount(value){this.configured=value.configured;this.environment=value.environment;$('xmax-environment').value=value.environment;
    $('xmax-account').textContent=value.configured?'已配置；密钥不会回显或写入日志':'尚未配置；先打开官方控制台创建密钥';this.handlers.config?.();}
  budget(){
    const minutes=Number($('xmax-minutes').value),flash=$('xmax-model').value==='x2.1-flash',unit=flash?.168:.336;
    $('xmax-budget').textContent=$('xmax-environment').value==='china'?`公开价估算：约 ¥${unit.toFixed(2)}/分钟，本次${minutes}分钟约 ¥${(unit*minutes).toFixed(2)}。以控制台报价为准。`:'国际账号采用独立报价；请先核实控制台单价。';
  }
  setRunning(value){this.running=value;for(const id of ['xmax-environment','xmax-key','xmax-save','xmax-forget','xmax-model','xmax-minutes','xmax-consent'])$(id).disabled=value;
    $('xmax-task').disabled=this.switching||(value&&!this.generating);}
  async switchTask(){
    if(!this.running){$('xmax-task-status').textContent='生成中也可切换，无需停止连接';return;}
    if(!this.generating||this.switching)return;
    const requested=$('xmax-task').value,previous=this.appliedTask,revision=this.revision;
    this.switching=true;this.setRunning(true);$('xmax-task-status').textContent='正在提交切换，画面将随后响应…';
    try{
      const applied=await this.engine.updateTransformation(transformation(requested));
      if(!applied||revision!==this.revision)return;
      this.appliedTask=requested;$('xmax-task-status').textContent='已提交：'+transformation(requested).label+'，等待云端画面响应';this.handlers.log('中途切换：'+transformation(requested).label);
    }catch(error){if(revision===this.revision){$('xmax-task').value=previous;$('xmax-task-status').textContent='切换未确认，请检查连接状态';this.handlers.message(error.message);}}
    finally{this.switching=false;this.setRunning(this.running);}
  }
  validate(){if(!this.configured)throw Error('请先配置并保存Xmax账号');if($('xmax-environment').value!==this.environment)throw Error('账号地区已修改，请先点击保存账号');if(!$('xmax-consent').checked)throw Error('请勾选云端上传与连接计费说明');}
  async start(reference,stream){
    this.validate();const revision=this.revision;
    if(!this.engine){const {XmaxEngine}=await import('./vendor/xmaxyinqing.js');this.engine=new XmaxEngine(this.api,{stage:this.handlers.stage,ready:()=>{this.generating=true;this.handlers.ready();},failure:this.handlers.failure,stats:this.handlers.stats,freeze:this.handlers.freeze});}
    if(revision!==this.revision)return;
    this.engine.outputActive=this.outputActive;this.active=true;
    this.generating=false;this.appliedTask=$('xmax-task').value;
    const started=Date.now(),minutes=Number($('xmax-minutes').value);
    this.timer=setInterval(()=>{$('xmax-session').textContent=`启动/连接已过 ${Math.floor((Date.now()-started)/1000)} 秒 · 最长 ${minutes} 分钟自动断开（此计时非账单）`;},1000);
    const condition=transformation(this.appliedTask);
    try{await this.engine.start({model:$('xmax-model').value,minutes,reference,stream,...condition,container:$('xmax-video')});}
    catch(error){clearInterval(this.timer);this.timer=null;this.active=!!this.engine.current;
      $('xmax-session').textContent=this.active?'断开未确认，请点击停止重试并检查官方控制台':'启动失败，未保持生成连接';throw error;}
  }
  async stop(){
    this.revision++;this.generating=false;this.setRunning(this.running);
    if(this.engine)await this.engine.stop();else await this.api.xmaxStop();
    this.active=false;clearInterval(this.timer);this.timer=null;$('xmax-session').textContent='已请求关闭RTC并撤销临时凭据；费用以控制台账单为准';
    $('xmax-task-status').textContent='已停止；下次生成使用当前所选方式';
  }
  setOutput(value){this.outputActive=value;if(this.engine)this.engine.outputActive=value;}
}
