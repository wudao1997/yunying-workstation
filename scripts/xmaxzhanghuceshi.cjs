// 无网络账号测试：签发请求、加密保存、取消竞争、撤销失败重试与敏感信息隔离。
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {XmaxAccount}=require('../desktop/xmaxzhanghu.cjs');
const report=path.resolve(__dirname,'../reports/xmax');fs.mkdirSync(report,{recursive:true});
const safe={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from('encrypted:'+s),decryptString:b=>b.toString().slice(10)};
let serial=0;
function make(fetcher){const root=fs.mkdtempSync(path.join(report,'account-'));const account=new XmaxAccount(root,safe,fetcher);return account;}
const ok=data=>({ok:true,status:200,json:async()=>({success:true,code:200,data})});
test('永久密钥不回显，签发限制与国内官方端点正确',async()=>{
  const calls=[],account=make(async(url,options)=>{calls.push({url,options});return ok({temporaryApiKey:'tk-testkey123',status:'active'});});
  account.save({key:'uk-privatekey123456',environment:'china'});
  assert.equal(JSON.stringify(account.status()).includes('privatekey'),false);
  const value=await account.prepare({model:'x2.1-flash',minutes:5});assert.equal(value.temporaryApiKey,'tk-testkey123');
  assert.equal(calls[0].url,'https://cloud.xmax.22duck.cn/open/api/v1/temporary-api-key');
  assert.deepEqual(JSON.parse(calls[0].options.body),{expireSeconds:300,pointsLimit:150,temporaryApiKeySessionLimit:1});
  await assert.rejects(account.prepare({model:'x2.1',minutes:5}),/已有/);
  await account.stop();assert.equal(calls[1].options.method,'PUT');assert.equal(account.active,false);
});
test('没有账号不联网，非法地区与时长不联网',async()=>{
  let calls=0;const account=make(async()=>{calls++;throw Error('unexpected');});
  await assert.rejects(account.prepare({model:'x2.1',minutes:5}),/API Key/);
  assert.throws(()=>account.save({key:'uk-testkey1234',environment:'evil'}),/地区/);
  await assert.rejects(account.prepare({model:'x2.1',minutes:500}),/无效/);assert.equal(calls,0);
});
test('取消发生在签发响应前时，迟到凭据会被撤销',async()=>{
  let release;const deferred=new Promise(resolve=>{release=resolve;});let revoked=0;
  const account=make(async(url)=>{if(url.endsWith('/inactive')){revoked++;return ok({status:'inactive'});}return deferred;});
  account.save({key:'uk-privatekey1234',environment:'china'});
  const pending=account.prepare({model:'x2.1',minutes:5});await account.stop();release(ok({temporaryApiKey:'tk-laterkey'}));
  await assert.rejects(pending,/取消/);assert.equal(revoked,1);assert.equal(account.active,false);
});
test('撤销失败不会误报断开，可再次停止重试',async()=>{
  let fail=true;const account=make(async(url)=>{if(url.endsWith('/inactive')&&fail)throw Error('secret-key-must-not-leak');return ok({temporaryApiKey:'tk-testkey123'});});
  account.save({key:'uk-privatekey1234',environment:'china'});await account.prepare({model:'x2.1',minutes:5});
  await assert.rejects(account.stop(),/未确认/);assert.equal(account.active,true);fail=false;await account.stop();assert.equal(account.active,false);
});
test('服务端错误正文中的密钥不会进入用户错误',async()=>{
  const account=make(async()=>({ok:false,status:401,json:async()=>({success:false,message:'uk-secret-key',code:401})}));
  account.save({key:'uk-privatekey1234',environment:'china'});
  await assert.rejects(account.prepare({model:'x2.1',minutes:5}),error=>!error.message.includes('secret-key')&&error.message.includes('401'));
});
