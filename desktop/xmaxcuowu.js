// 云端错误分类：只返回固定原因与数字状态，不把响应正文、URL签名或密钥写到日志。
export function classifyXmaxError(error,stage,violation){
  const message=String(error?.message||'');
  let kind='UNKNOWN',reason='请检查账号地区、余额、网络与参考图';
  if(violation){kind='SECURITY_POLICY';reason='上传或连接被安全策略拦截，请更新工作台并查看日志中的目标域名';}
  else if(/CORS|network|Failed to fetch|网络/i.test(message)){kind='NETWORK';reason='网络请求失败，请检查代理、防火墙及网络连接';}
  else if(/timeout|timed out|超时/i.test(message)){kind='TIMEOUT';reason='请求超时，请检查网络后重试';}
  else if(/AccessDenied|permission|Forbidden/i.test(message)){kind='PERMISSION';reason='存储服务拒绝访问，请检查账号的上传权限';}
  else if(/signature|security token|expired|token.*invalid/i.test(message)){kind='STORAGE_CREDENTIAL';reason='上传凭证或签名无效，请停止后重新连接，并检查系统时间';}
  else if(/not a constructor|not defined|Cannot find|import/i.test(message)){kind='SDK_RUNTIME';reason='上传组件加载失败，请重启更新后的工作台';}
  else if(/file.*name|empty|image|format/i.test(message)){kind='REFERENCE';reason='请重新导入清晰的JPG或PNG人物图片';}
  const code=/^[A-Z0-9_-]{1,50}$/.test(String(error?.code))?error.code:'UNKNOWN';
  const diagnostic={stage,code,kind};
  if(Number.isInteger(error?.httpStatus))diagnostic.httpStatus=error.httpStatus;
  if(violation){diagnostic.blockedOrigin=violation.origin;diagnostic.directive=violation.directive;}
  return {text:`Xmax${stage==='upload'?'参考图上传':'启动'}失败（${code}）：${reason}`,diagnostic};
}
