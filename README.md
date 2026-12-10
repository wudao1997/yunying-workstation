# 云映工作台 · Yunying Workstation

Windows 人物实时变换演示工作台。Electron 桌面端，支持 Xmax 云端实时人物/服装变换，以及可选的本地人像研究引擎。

## 功能与边界

- 摄像头原画与生成画面对照；导入 JPG、PNG、WebP 参考图。
- Xmax X2.1 / Flash：人物＋服装、只换服装；生成中更新变换条件，换装时请求恢复原脸。
- 停止时关闭 RTC 并撤销临时凭据，保留最后一帧；独立输出窗口可由 OBS 窗口采集。
- 永久 API Key 使用 Windows 安全存储加密保存，仅向 SDK 提供受限临时凭据。
- 可选 GHOST、INSwapper、FasterLivePortrait 本地研究模式。前两者只换脸；FasterLivePortrait 仅驱动头部表情。它们不能直接完成全身服装替换。

云端会上传所选参考图与摄像头视频，按服务端规则计费。模型效果、背景保持、服装还原与延迟受输入、网络及平台影响；切换指令不保证零延迟生效。OBS 输出中转上限15FPS，宽度不超过1280，主预览直接渲染SDK视频。

## 快速开始：Xmax 云端

运行环境：Windows 10/11 x64、Node.js 24 LTS、npm。云端模式不要求本地CUDA模型。

```powershell
npm ci
npm run build:xmax
npm start
```

导入自己的参考人物图，选择“Xmax · 实时人物与换装”。在工作台本机填写官方控制台创建的API Key，选择匹配账号地区，保存后选择最长会话时长，并勾选上传/计费说明。建议首次选择5分钟再开始。不要把密钥提交到GitHub或发送给其他人。

生成就绪后可中途切换变换方式；更改模型、账号、参考图需先停止。结束后点击停止；网络故障导致断开未确认时请到平台控制台核查。定格画面只保留在内存，不是持续云端生成。

没有第三方示例图也能启动；首次运行请导入自己的图片。仓库不包含账号、私人素材、模型、缓存、日志或二进制程序。

## Windows EXE 构建

```powershell
npm run package
```

输出 `release/云映工作台/云映工作台.exe` 及完整依赖目录；同时编译并同步桌面 `云映工作台.exe` 启动入口。桌面入口依赖当前项目发行目录，不是单文件便携包。编译入口使用Windows自带.NET Framework64 C#编译器。更新前关闭工作台。可用 `npm run sync:desktop` 单独同步桌面入口，失败会使构建报错。

## 可选本地研究环境

Python3.10与NVIDIA CUDA环境。先创建`.venv`，按PyTorch官方说明安装匹配驱动的PyTorch2.5.1 CUDA12.4版本，再安装 `requirements-local.txt`。该文件是开发环境版本记录，其他机器可能需要调整。使用 `scripts/shenjingmoxingxiazai.py` 下载研究模型前，请先阅读上游许可。

FasterLivePortrait需自行克隆 https://github.com/warmshao/FasterLivePortrait 到 `third_party/FasterLivePortrait`，参考开发时提交 `8aad3602177547aaa5e4beec0c3ef5b7944e7a1f`；其依赖、ONNX模型下载/转换见上游和本仓库脚本。此路径没有一键安装保证。

## 验证

```powershell
node scripts/xmaxzhanghuceshi.cjs
node scripts/xmaxyinqingceshi.cjs
```

前者使用假账号服务验证凭据和撤销；后者使用模拟SDK验证切换、定格及取消竞争，不调用付费模型。Electron界面验证：`node_modules/electron/dist/electron.exe scripts/xmaxjiemianyanzheng.cjs --live-controls`，该模式模拟账号并禁止外网。

真实上传诊断脚本的 `--live` 会使用本机已配置账号上传无人物测试PNG，但不启动视频生成；请在理解行为后手动运行。真实人物效果与长时直播应另行验收。

## 代码位置

- `desktop/`：Electron主进程、安全桥、界面、Xmax会话、原脸恢复条件、定格和HTTPS上传适配。
- `scripts/`：构建、桌面同步、研究模型工具及验证脚本。
- `THIRD_PARTY_NOTICES.md`：依赖与模型许可边界。

## 许可

本仓库原创代码采用MIT许可证。第三方代码、SDK、模型权重和云端服务遵循各自条款，MIT不授予这些权重或服务额外的商用权利。请仅使用有权使用的人物和素材，并按直播平台要求标识AI演示。
