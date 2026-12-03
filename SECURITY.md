# 安全说明

## 报告问题

请通过 GitHub Security Advisories（仓库 → Security → Advisories）私下报告安全问题，不要在公开 Issue 中贴出可利用细节。

## 设计边界

- 星火EDA 是本地桌面应用，不监听网络端口、不提供远程服务。
- 渲染进程启用 `contextIsolation`，通过 `preload.js` 暴露有限 IPC。
- 嘉立创商城使用 `<webview>` 加载官方 HTTPS 页面，禁止任意导航到非官方域名。
- 文件读写限制在项目目录、导出目录与用户显式选择的位置。

## 已知限制

- FPGA 仿真器、PCB DRC、Gerber 生成器为教学级实现，不应直接用于量产。
- 安装包在完成代码签名前可能触发 Windows SmartScreen；请从本仓库 Releases 下载并核对 `SHA256SUMS.txt`。
