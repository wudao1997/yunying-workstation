// 编译带当前版本号的桌面启动EXE，验证其目标后同步至当前Windows用户的真实桌面。
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const root=path.resolve(__dirname,'..');
function syncDesktop(){
  const version=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
  if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('桌面EXE要求三段数字版本号');
  const target=path.join(root,'release','云映工作台','云映工作台.exe');
  if(!fs.existsSync(target))throw Error('请先生成完整工作台，再同步桌面EXE');
  const cache=path.join(root,'.cache','zhuomian'),release=path.join(root,'release','qidongqi');
  fs.mkdirSync(cache,{recursive:true});fs.mkdirSync(release,{recursive:true});
  const source=fs.readFileSync(path.join(root,'desktop','zhuomianqidong.cs'),'utf8')
    .replaceAll('__APP_VERSION__',version).replaceAll('__ASSEMBLY_VERSION__',version+'.0')
    .replace('__TARGET_LITERAL__','@"'+target.replaceAll('"','""')+'"');
  const sourceFile=path.join(cache,'yunyingqidong.cs'),exe=path.join(release,'云映工作台.exe');
  fs.writeFileSync(sourceFile,'\uFEFF'+source);
  const compiler=path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  execFileSync(compiler,['/nologo','/target:winexe','/optimize+','/reference:System.Windows.Forms.dll','/out:'+exe,sourceFile],{windowsHide:true,stdio:'pipe'});
  execFileSync(exe,['--verify'],{windowsHide:true,stdio:'pipe'});
  const desktop=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"[Environment]::GetFolderPath('Desktop')"],{windowsHide:true,encoding:'utf8'}).trim();
  if(!desktop||!path.isAbsolute(desktop)||!fs.existsSync(desktop))throw Error('无法确认Windows桌面目录');
  const destination=path.join(desktop,'云映工作台.exe');fs.copyFileSync(exe,destination);
  execFileSync(destination,['--verify'],{windowsHide:true,stdio:'pipe'});
  const result={version,desktop:destination,target,verified:true};
  fs.mkdirSync(path.join(root,'reports','zhuomian'),{recursive:true});
  fs.writeFileSync(path.join(root,'reports','zhuomian','tongbu.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));return result;
}
module.exports={syncDesktop};
if(require.main===module)try{syncDesktop();}catch(error){console.error('桌面EXE同步失败：'+error.message);process.exitCode=1;}
