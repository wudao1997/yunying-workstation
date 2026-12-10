// 打包官方SDK与其锁定的运行依赖，保留许可证；不依赖运行时CDN脚本。
const {build}=require('esbuild'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..');
const sdkAlias={'cos-js-sdk-v5':path.join(root,'desktop/xmaxcos.cjs')};
async function bundle(){
  const target=path.join(root,'desktop/vendor');fs.mkdirSync(target,{recursive:true});
  // 只清理本脚本生成的固定文件名，避免多次构建遗留旧依赖块。
  for(const name of fs.readdirSync(target))if(/^(chunk-.*\.js(?:\.LEGAL\.txt)?|xmaxyinqing\.js(?:\.LEGAL\.txt)?)$/.test(name))fs.unlinkSync(path.join(target,name));
  await build({entryPoints:[path.join(root,'desktop/xmaxyinqing.js')],alias:sdkAlias,outdir:target,bundle:true,splitting:true,format:'esm',platform:'browser',target:'chrome140',minify:true,legalComments:'linked',chunkNames:'chunk-[hash]'});
  fs.copyFileSync(path.join(root,'node_modules/@xmaxai/web-sdk/LICENSE'),path.join(target,'XMAX-LICENSE.txt'));
}
module.exports={sdkAlias};
if(require.main===module)bundle().catch(error=>{console.error(error);process.exitCode=1;});
