// 只读诊断：本机解密账号请求STS，再检查COS预检响应；不上传图片、不建立生成会话、不输出密钥。
const {app,safeStorage}=require('electron'),fs=require('fs'),path=require('path');
const {XmaxAccount}=require('../desktop/xmaxzhanghu.cjs');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'reports/xmax');fs.mkdirSync(folder,{recursive:true});app.setPath('userData',path.join(root,'user_data/electron'));
app.whenReady().then(async()=>{
  const account=new XmaxAccount(root,safeStorage),result={kind:'read-only STS and CORS preflight',uploaded:false,generationCalls:0};
  try{
    const credentials=account.credentials();const sts=await account.request(credentials,'/cos/sts','GET');
    result.stsValid=!!(sts?.bucket&&sts?.region&&sts?.credentials?.accessKeyId&&sts?.credentials?.secretAccessKey&&sts?.credentials?.sessionToken);
    if(!/^[a-zA-Z0-9-]+$/.test(sts.bucket)||!/^[a-zA-Z0-9-]+$/.test(sts.region))throw Error('Unexpected storage endpoint');
    const endpoint=`https://${sts.bucket}.cos.${sts.region}.myqcloud.com/`;
    const response=await fetch(endpoint+encodeURI(sts.prefix||'')+'diagnostic-no-object.png',{method:'OPTIONS',headers:{Origin:'http://127.0.0.1:12345','Access-Control-Request-Method':'PUT','Access-Control-Request-Headers':'authorization,content-type,x-cos-security-token'},signal:AbortSignal.timeout(15000)});
    result.preflightStatus=response.status;result.allowedOrigin=response.headers.get('access-control-allow-origin');result.allowedMethods=response.headers.get('access-control-allow-methods');
    const text=await response.text();const match=text.match(/<Code>([A-Za-z0-9]+)<\/Code>/);if(match)result.storageCode=match[1];
  }catch(error){result.error=String(error.message||error.name).replace(/(?:uk-|tk-)[A-Za-z0-9_-]+/g,'[redacted]');}
  fs.writeFileSync(path.join(folder,'wangluo.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));app.exit(0);
});
