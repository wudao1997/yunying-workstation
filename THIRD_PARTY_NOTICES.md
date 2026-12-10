# 第三方与模型说明

| 项目 | 集成层级 | 许可边界 |
|---|---|---|
| XmaxSDK-Web | npm @xmaxai/web-sdk 1.1.5，打包时引入 | MIT SDK；模型与云服务不是本仓库权重，受平台服务条款约束 |
| Tencent COS JS SDK | 通过Xmax依赖使用HTTPS适配器 | 保留包内许可；从源码入口编译以应用fast-xml-parser覆盖版本 |
| Electron / esbuild / RTC等npm间接依赖 | package-lock.json锁定 | 各包附带许可；生成资源保留法律声明 |
| FasterLivePortrait | 用户自行下载，Python动态导入 | 上游MIT代码；权重及底层组件各自许可仍需核查 |
| FaceFusion模型资产 | 独立实现输入对齐和推理适配，下载脚本引用发布地址 | 不分发FaceFusion应用代码；模型许可与代码许可分别判断 |
| Deep-Live-Cam | 对照研究，没有分发其应用源码 | 上游AGPL-3.0；本项目只是独立适配同款INSwapper模型，不能当作整套上游软件 |
| ArcFace / INSwapper预训练模型 | 可选本地研究，未附带权重 | 上游预训练模型通常有限制商业用途，直播商业使用须另获许可 |
| GHOST / CrossFace等资产 | 可选本地研究，未附带权重 | 下载清单标签仅供提示，使用前须核实各模型上游实际条款 |

来源：https://github.com/Xmax-AI/XmaxSDK-Web 、https://github.com/warmshao/FasterLivePortrait 、https://github.com/facefusion/facefusion-assets 、https://github.com/hacksider/Deep-Live-Cam 。本仓库不随附这些上游仓库、私人样图或模型，不提供其许可担保。
