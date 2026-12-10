// Xmax本机凭据与临时会话：永久密钥仅在主进程解密，临时密钥限制时长、积分和并发。
const fs = require('fs');
const path = require('path');
const BASES = {china:'https://cloud.xmax.22duck.cn/open/api/v1',global:'https://api.xmax.cloud/open/api/v1'};
class XmaxAccount {
  constructor(root, safeStorage, fetcher = fetch, notify = ()=>{}) {
    this.file=path.join(root,'user_data','xmax','zhanghu.json');
    this.safe=safeStorage;this.fetcher=fetcher;this.notify=notify;this.leases=new Set();this.revision=0;this.pending=false;
  }
  read(){try{return JSON.parse(fs.readFileSync(this.file,'utf8'));}catch{return {};}}
  status(){const c=this.read();return {configured:!!(process.env.XMAX_API_KEY||c.encryptedKey),environment:c.environment||'china',encryptionAvailable:this.safe.isEncryptionAvailable()};}
  save({key,environment}){
    if(this.pending||this.leases.size)throw Error('请先断开Xmax连接再修改账号');
    if(!Object.hasOwn(BASES,environment))throw Error('无效的账号地区');
    const old=this.read();let encryptedKey=old.encryptedKey;
    if(key){if(typeof key!=='string'||!/^uk-[A-Za-z0-9_-]{8,250}$/.test(key.trim()))throw Error('请输入官方控制台创建的 uk- 永久密钥');
      if(!this.safe.isEncryptionAvailable())throw Error('Windows安全存储不可用，未保存密钥');
      encryptedKey=this.safe.encryptString(key.trim()).toString('base64');}
    if(!encryptedKey&&!process.env.XMAX_API_KEY)throw Error('请先填写API Key');
    fs.mkdirSync(path.dirname(this.file),{recursive:true});
    fs.writeFileSync(this.file,JSON.stringify({environment,encryptedKey},null,2),{mode:0o600});return this.status();
  }
  forget(){if(this.pending||this.leases.size)throw Error('请先断开Xmax连接');fs.rmSync(this.file,{force:true});return this.status();}
  credentials(){const c=this.read();const key=process.env.XMAX_API_KEY||(c.encryptedKey?this.safe.decryptString(Buffer.from(c.encryptedKey,'base64')):'');
    if(!key)throw Error('请在Xmax云端设置中保存API Key');return {key,environment:c.environment||'china'};}
  async request(credentials,route,method='POST',body){
    let response;try{response=await this.fetcher(BASES[credentials.environment]+route,{method,headers:{'X-Api-Key':credentials.key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000),redirect:'error'});}catch{throw Error('Xmax网络请求失败或超时，请检查账号地区和网络');}
    let value;try{value=await response.json();}catch{throw Error('Xmax返回了无法识别的响应');}
    // 不把响应正文或请求头写入日志，避免服务错误回显凭据。
    if(!response.ok||!(value.success===true||(value.success===undefined&&value.code===200)))throw Error(`Xmax请求失败（HTTP ${response.status}，代码 ${Number.isFinite(value.code)?value.code:'未知'}），请检查密钥、余额与权限`);
    return value.data;
  }
  async prepare({model,minutes}){
    if(this.pending||this.leases.size)throw Error('已有Xmax连接，请先停止');
    if(!['x2.1','x2.1-flash'].includes(model)||![5,10,30,60].includes(minutes))throw Error('无效的模型或会话时长');
    const credentials=this.credentials(),revision=this.revision;this.pending=true;
    try{
      const data=await this.request(credentials,'/temporary-api-key','POST',{expireSeconds:minutes*60,pointsLimit:Math.ceil(minutes*60*(model==='x2.1-flash'?.5:1)),temporaryApiKeySessionLimit:1});
      if(!data||typeof data.temporaryApiKey!=='string'||!/^tk-[A-Za-z0-9_-]+$/.test(data.temporaryApiKey))throw Error('Xmax未返回有效临时凭据');
      const lease={key:data.temporaryApiKey,credentials,timer:null};this.leases.add(lease);
      if(revision!==this.revision){await this.revoke(lease);throw Error('本次启动已取消');}
      lease.timer=setTimeout(()=>{this.notify({type:'xmax-expired'});this.stop().catch(()=>{});},minutes*60000);
      return {temporaryApiKey:lease.key,environment:credentials.environment,expireTimestamp:data.expireTimestamp};
    }finally{this.pending=false;}
  }
  async revoke(lease){clearTimeout(lease.timer);await this.request(lease.credentials,`/temporary-api-key/${encodeURIComponent(lease.key)}/inactive`,'PUT');this.leases.delete(lease);}
  async stop(){this.revision++;if(this.stopPromise)return this.stopPromise;
    this.stopPromise=(async()=>{const result=await Promise.allSettled([...this.leases].map(lease=>this.revoke(lease)));if(result.some(r=>r.status==='rejected'))throw Error('云端凭据撤销未确认，请在Xmax控制台检查会话；临时凭据会按设置到期');})();
    try{await this.stopPromise;}finally{this.stopPromise=null;}}
  get active(){return this.pending||this.leases.size>0;}
}
module.exports={XmaxAccount,BASES};
