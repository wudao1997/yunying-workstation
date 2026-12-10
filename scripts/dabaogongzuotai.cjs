// 生成本机可启动EXE目录；推理依赖从项目目录查找，不宣称跨电脑独立发行。
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),target=path.join(root,'release','云映工作台');
fs.mkdirSync(target,{recursive:true});
fs.cpSync(path.join(root,'node_modules/electron/dist'),target,{recursive:true});
fs.renameSync(path.join(target,'electron.exe'),path.join(target,'云映工作台.exe'));
const app=path.join(target,'resources/app');fs.mkdirSync(app,{recursive:true});
fs.cpSync(path.join(root,'desktop'),path.join(app,'desktop'),{recursive:true});
fs.copyFileSync(path.join(root,'package.json'),path.join(app,'package.json'));
console.log(path.join(target,'云映工作台.exe'));
// 用户要求每次更新同步桌面入口；失败须让打包报错，避免只更新E盘却留下旧桌面版本。
require('./tongbuzhuomian.cjs').syncDesktop();
