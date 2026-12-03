# 星火EDA · SparkEDA

一体化电子设计工作台：**原理图 + LTspice 电路仿真 + FPGA + PCB + 3D 外壳 + 嘉立创商城 + BOM 交付**，全部中文界面，一个窗口完成从想法到打样。

> 面向电子类课程设计、嵌入式入门和中小型硬件项目。安装包自带运行时，外机不需要安装 Node / Electron / Python；电路仿真调用本机 LTspice。

![星火EDA 首页](docs/screenshots/home.png)

## 下载

前往 [Releases](../../releases/latest) 下载：

| 文件 | 用途 |
|---|---|
| `星火EDA-Setup-<version>.exe` | 推荐。单文件安装包，约 126 MiB，无需管理员权限 |
| `星火EDA-<version>-portable.zip` | 免安装便携版，解压后双击 `星火EDA.exe` |
| `SHA256SUMS.txt` | 校验和 |

首次运行若 Windows 提示“已保护你的电脑”，点 **更多信息 → 仍要运行**。这是未签名 exe 的常规提示；签名流程见 [CODE_SIGNING.md](CODE_SIGNING.md)。

## 功能

| 模块 | 内容 |
|---|---|
| 原理图 | 拖拽放置、自动连线、中文属性、ERC、撤销/重做、SVG/PNG 导出 |
| 电路仿真 | 调用本机 LTspice，支持 AC / 瞬态 / 直流工作点；自动解析 `.raw`，波形缩放、游标、−3dB 带宽、相位、CSV/PNG 导出 |
| FPGA | Verilog 子集编辑、语法高亮、事件仿真、约束与资源估算、数字波形 |
| PCB | 2 层板布局/布线、DRC、封装库、RS-274X Gerber、钻孔、BOM |
| 3D 建模 | Three.js 参数化外壳、开孔/螺丝/倒角、分层剖切、STL 导出 |
| 元件商城 | 内嵌嘉立创官方商城 `https://www.szlcsc.com/`，选型后加入 BOM |
| BOM / 交付 | SPICE 网表、BOM CSV、Gerber、设计报告、项目交付包 |
| 主题 | 6 套预设；面板/强调/辅助/画布自由配色；渐变/网格/本机图片背景；透明度/模糊/暗化；主题导入导出 |

### 界面

| 原理图 | 仿真 |
|---|---|
| ![原理图](docs/screenshots/schematic.png) | ![仿真](docs/screenshots/simulation.png) |

| FPGA | PCB |
|---|---|
| ![FPGA](docs/screenshots/fpga.png) | ![PCB](docs/screenshots/pcb.png) |

| 3D 外壳 | 嘉立创商城 |
|---|---|
| ![3D](docs/screenshots/3d-model.png) | ![商城](docs/screenshots/mall.png) |

| BOM 交付 | 主题与背景 |
|---|---|
| ![BOM](docs/screenshots/bom.png) | ![主题](docs/screenshots/theme-ocean.png) |

| 安装向导 | 设置 |
|---|---|
| ![安装](docs/screenshots/installer.png) | ![设置](docs/screenshots/settings.png) |

## 安装

### Windows 安装版（推荐）

1. 下载 `星火EDA-Setup-<version>.exe`。
2. 双击，选择安装目录（默认 `%LOCALAPPDATA%\Programs\星火EDA`，无需管理员权限）。
3. 可勾选桌面快捷方式、开始菜单、安装后立即启动。
4. 卸载：Windows 设置 → 应用 → 星火EDA；默认保留 `文档\星火EDA` 的项目与主题。

安装包会先解压到临时目录，再复制到安装目录，请预留约 700 MB 空间。

### 便携版

下载 `星火EDA-<version>-portable.zip`，解压到任意目录，双击 `星火EDA.exe`。项目与设置保存在软件目录。

### 运行依赖

- Windows 10 / 11 64 位
- 电路仿真：本机安装 [LTspice](https://www.analog.com/en/resources/design-tools-and-calculators/ltspice-simulator.html)（免费）
- 嘉立创商城：联网
- 其余功能离线可用

## 从源码构建

要求：Windows 10/11、Node.js 24、npm、.NET Framework 4.8（`csc.exe`）、7-Zip（可选，构建脚本会回退到 `Compress-Archive`）。

```powershell
npm ci
powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1 -Version 1.0.0
```

输出：

```text
dist/星火EDA-Setup-1.0.0.exe
dist/星火EDA-1.0.0-portable.zip
dist/SHA256SUMS.txt
```

构建脚本会：

1. 复制 `node_modules/electron/dist` 作为运行时；
2. 组装便携版与安装器资源；
3. 用 `csc.exe` 编译卸载器与单文件启动器；
4. 生成签名输入 zip 和最终 exe；
5. 计算 SHA-256。

## 代码签名

本项目计划通过 **SignPath Foundation** 申请免费的开源 Windows 代码签名。GitHub 本身不签发代码签名证书；申请与配置步骤见 [CODE_SIGNING.md](CODE_SIGNING.md)。

签名后，Windows 会显示 **SignPath Foundation** 为发布者。SmartScreen 信誉仍需时间积累，早期签名版本仍可能提示。

## 隐私

- 无遥测、无账号系统、不上传项目文件。
- 嘉立创商城是内嵌官方网页，登录/购物车/下单都在官方页面完成；本软件不保存商城账号。
- 电路仿真调用本机 LTspice，网表与结果只在本机。
- 详见 [PRIVACY.md](PRIVACY.md)。

## 已知边界

- FPGA 引擎为教学级，Gerber 为简化教学输出；正式打样前请用厂商工具与嘉立创下单助手复核。
- 元件库、封装库为内置示例，不覆盖所有器件。
- 安装包未做商业代码签名前，Windows 可能提示未知发布者。

## 许可证

[MIT](LICENSE)。第三方依赖与图标来源见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
