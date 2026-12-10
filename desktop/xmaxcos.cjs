// Xmax上传适配：本机页面为HTTP，但COS凭据和图片必须始终走HTTPS；同时设置网络超时。
// 从COS源码入口打包，确保package-lock中的XML解析安全修复实际进入发行资源。
const COS=require('../node_modules/cos-js-sdk-v5/index.js');
class HttpsCOS extends COS {
  constructor(options){super({...options,Protocol:'https:',Timeout:20000,ChunkRetryTimes:1});}
}
module.exports=HttpsCOS;
