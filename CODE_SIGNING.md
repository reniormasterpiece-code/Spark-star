# 代码签名政策 / Code Signing Policy

星火EDA（SparkEDA）是 MIT 许可的开源项目。Windows 发布包计划通过 **SignPath Foundation** 提供的免费开源代码签名服务签名。

> **GitHub 本身不签发 Windows 代码签名证书。** GitHub 提供的是仓库、Actions 和 Release；免费的开源签名渠道是 SignPath Foundation，付费渠道包括 Azure Trusted Signing、SSL.com 等。

## 当前状态

- `v1.0.0` 及更早的构建**未签名**，Windows 可能显示“未知发布者”。
- 签名配置代码已经放在仓库中（`.github/workflows/release.yml`、`.signpath/artifact-configuration.xml`），等待 SignPath Foundation 审核。
- 签名开启后，Release 页面会同时提供 `SHA256SUMS.txt` 与 GitHub Artifact Attestation，便于校验来源。

## 签名范围

每次发布对以下文件签名：

| 文件 | 说明 |
|---|---|
| `星火EDA-Setup-<version>.exe` | 单文件安装包，用户双击的第一个可执行文件 |

安装包内的主程序 `星火EDA.exe` 与卸载器暂不单独提交 SignPath；安装包签名后，Windows 对安装过程的发布者显示为 SignPath Foundation。后续可把主程序加入同一 artifact configuration，做“先签主程序、再打包、再签安装包”的两步签名。

> 注意：单文件安装包本身已经包含完整应用，签名对象是安装包 exe；安装在用户机器上的 `星火EDA.exe` 在首期仍是未签名文件。若需要主程序也显示已验证发布者，请按 SignPath 的两步签名流程扩展 workflow。

## 证书与签名服务

- 证书：**SignPath Foundation** 的 Authenticode 证书。
- 签名服务：**SignPath.io**，由 GitHub Actions 的可信构建系统提交签名请求。
- 每次签名请求由项目维护者**人工批准**。

Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

## 构建与签名流程

1. 推送 `v*` 标签，或手动运行 **Release** workflow。
2. GitHub 托管的 `windows-latest` runner 从本仓库源码执行 `scripts/build-windows.ps1`，生成未签名安装包与主程序。
3. 将待签名文件打包为 workflow artifact（zip 根目录为 `.exe`）。
4. 若已配置 SignPath secrets/variables，workflow 调用 `signpath/github-action-submit-signing-request` 提交请求。
5. 维护者在 SignPath 中批准；签名完成后 workflow 下载签名文件，生成最终 Release 资产与 `SHA256SUMS.txt`。
6. 未配置签名时，Release 仍会发布未签名构建，并在说明中标注 **Unsigned Windows build**。

所有二进制均由 GitHub 托管的 runner 从公开源码构建，不使用维护者本机预编译产物。

## 角色

| 角色 | 人员 | 职责 |
|---|---|---|
| Maintainer / Committer | 仓库所有者 | 提交代码、触发 Release、维护构建脚本 |
| Reviewer | 仓库所有者 | 审核发布内容与版本号 |
| Signing Approver | 仓库所有者 | 在 SignPath 中逐次批准签名请求 |

项目目前为个人维护，以上角色由同一人承担；如增加维护者，会在此更新。

## 隐私

星火EDA 不收集遥测，不上传项目文件。嘉立创商城是内嵌的官方网页，账号与下单信息由嘉立创官方页面处理；电路仿真调用本机 LTspice。详见 [PRIVACY.md](PRIVACY.md)。

## 卸载

安装包会在 Windows“设置 → 应用”注册卸载入口，并提供 `卸载\卸载星火EDA.exe`。卸载默认保留 `文档\星火EDA` 中的项目与主题设置，用户可勾选同时删除。

## 申请与配置

### 1. 申请前检查

- [ ] 仓库公开，LICENSE 为 OSI 认可许可证（MIT）。
- [ ] 已有可下载的 Release，且 Release 中的安装包能正常安装/卸载。
- [ ] README 描述功能、下载方式、隐私与卸载。
- [ ] 构建在 GitHub 托管的 Windows runner 上完成。
- [ ] 维护者 GitHub 账号开启 2FA。
- [ ] 本文件包含 SignPath 要求的政策声明、角色、隐私与卸载说明。

### 2. 提交申请

打开 <https://signpath.org/apply>，填写：

| 字段 | 建议填写 |
|---|---|
| Project / repository URL | `https://github.com/<你的用户名>/spark-eda` |
| License | MIT |
| Download / release URL | `https://github.com/<你的用户名>/spark-eda/releases` |
| Code signing policy URL | `https://github.com/<你的用户名>/spark-eda/blob/main/CODE_SIGNING.md` |
| Description | 中文电子设计工作台，Windows x64；首期签名单文件安装包 `星火EDA-Setup-*.exe`；GitHub Actions 构建 |
| Maintainer | 你的姓名与邮箱 |

### 3. 审批后配置 SignPath

在 <https://app.signpath.io>：

1. 添加 **GitHub.com** trusted build system，并关联项目。
2. 创建 project，slug 建议 `spark-eda`。
3. 创建 artifact configuration，slug 建议 `windows-exe`，内容使用仓库中的 `.signpath/artifact-configuration.xml`。
4. 创建 signing policy，slug 建议 `release-signing`，选择 SignPath Foundation 证书；审批方式设为 **manual approval**；限制为 GitHub.com trusted build。
5. 创建 CI 用户（Submitter 角色），生成 API token；记录 Organization ID。

### 4. 配置 GitHub

Repository → Settings → Secrets and variables → Actions：

| 类型 | 名称 | 值 |
|---|---|---|
| Secret | `SIGNPATH_API_TOKEN` | CI 用户的 API token |
| Variable | `SIGNPATH_ORGANIZATION_ID` | SignPath Organization ID（GUID） |
| Variable | `SIGNPATH_PROJECT_SLUG` | `spark-eda` |
| Variable | `SIGNPATH_SIGNING_POLICY_SLUG` | `release-signing` |
| Variable | `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG` | `windows-exe` |
| Variable | `SIGNPATH_SIGNING_ENABLED` | `true` |

缺少 secret 或 `SIGNPATH_SIGNING_ENABLED=true` 时，workflow 会跳过签名并发布未签名版本。

### 5. 签名后验证

```powershell
signtool verify /pa /v .\星火EDA-Setup-1.0.0.exe
Get-AuthenticodeSignature .\星火EDA-Setup-1.0.0.exe | Format-List
```

应看到 `Status : Valid`，签名者为 SignPath Foundation。

> SmartScreen 信誉按证书和文件逐步积累。刚签名的版本仍可能提示“Windows 已保护你的电脑”，需要下载量与时间；只有 EV 证书曾有过即时信誉，且该政策也已变化。

## 参考

- SignPath Foundation：<https://signpath.org/>
- 申请：<https://signpath.org/apply>
- 条款：<https://signpath.org/terms>
- GitHub trusted build：<https://docs.signpath.io/trusted-build-systems/github>
- Action：<https://github.com/signpath/github-action-submit-signing-request>
