// 仅监听本机的静态资源服务，随机路径隔离工作台；无文件上传或账号HTTP接口。
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
async function serveDesktop(directory){
  const prefix='/'+crypto.randomBytes(24).toString('hex')+'/';
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.wasm':'application/wasm'};
  const server=http.createServer((req,res)=>{
    const raw=req.url.split('?')[0];
    if(req.method!=='GET'||!raw.startsWith(prefix)){res.writeHead(404);res.end();return;}
    let name;try{name=decodeURIComponent(raw.slice(prefix.length));}catch{res.writeHead(400);res.end();return;}
    const target=path.resolve(directory,name);
    if(!target.startsWith(path.resolve(directory)+path.sep)||!(name==='gongzuotai.html'||/^[a-z0-9-]+\.(js|css)$/.test(name)||name.startsWith('vendor/'))){res.writeHead(404);res.end();return;}
    fs.stat(target,(error,stat)=>{if(error||!stat.isFile()){res.writeHead(404);res.end();return;}
      res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'});fs.createReadStream(target).pipe(res);
    });
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  return {url:`http://127.0.0.1:${server.address().port}${prefix}gongzuotai.html`,close:()=>server.close()};
}
module.exports={serveDesktop};
