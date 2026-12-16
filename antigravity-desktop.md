# Antigravity 桌面版接入 EXAI

这篇教程以 Windows 为例。先用 Google 账号登录 Antigravity，再通过 CC Switch 配置 EXAI 的 Gemini 模型。已登录的用户可以直接从[安装 CC Switch](#switch)开始。

[检查账号](#account) → [安装并登录](#install) → [安装 CC Switch](#switch) → [添加 EXAI](#provider) → [验证调用](#verify)

## 1. 检查网络与 Google 账号 {#account}

确认可以正常打开 Google 登录页面，并准备一个符合 Antigravity 使用条件的 Google 账号。如果能正常登录，请跳到下一步。

### 账号不符合使用条件 {#eligibility}

遇到下图中的 **This account is ineligible** 提示，先打开登录页的 FAQ 核对账号资格和支持地区。此时客户端尚未连接 EXAI，更换 API Key 无法解决登录问题。

![Antigravity 提示当前账号不符合使用条件](/docs/antigravity/desktop-images/1.png)

如果 Google 账号关联的地区确实有误，可通过 [Google 地区关联表单](https://policies.google.com/country-association-form) 如实提交更正申请。

![Google 账号地区关联更正表单](/docs/antigravity/desktop-images/2.png)

如果出现 **Verify**，请按 Google 登录页面的提示在自己的设备上完成验证。不要分享验证码或登录二维码。

## 2. 下载安装并登录 Antigravity {#install}

打开 [Antigravity 下载页](https://antigravity.google/download/)，下载适合自己系统的安装包。安装后启动应用，点击 **Continue with Google** 完成登录。

![Antigravity 的 Google 登录入口](/docs/antigravity/desktop-images/4.png)

进入主界面后，找到底部输入框旁的模型选择器。稍后将在这里选择通过 EXAI 添加的模型。

![Antigravity 主界面与底部模型选择器](/docs/antigravity/desktop-images/5.png)

## 3. 安装 CC Switch {#switch}

从 [CC Switch 发布页](https://github.com/farion1231/cc-switch/releases) 下载 Windows 安装包。已安装的用户可以直接打开应用。

CC Switch 是第三方配置工具，会将网关地址和密钥写入本机。请确认信任该工具后再输入密钥。

## 4. 添加 EXAI 供应商 {#provider}

在左侧选择 **Antigravity**，点击右上角的 **＋ 添加供应商**，选择 **自定义配置**。

![CC Switch 中的 Antigravity 供应商列表](/docs/antigravity/desktop-images/6.png)

### 填写连接信息 {#settings}

在[模型广场](https://ai.exrobottech.com/pricing)确认所选 Gemini 模型支持 Chat Completions，然后[创建对应分组的个人 API Key](/docs/start/#create-key)。

| 字段 | 填写内容 |
| --- | --- |
| 名称 | `EXAI` |
| 官网链接 | `https://ai.exrobottech.com` |
| API Key | 使用 `gemini` 分组的个人密钥 |
| 请求地址 | `https://ai.exrobottech.com/v1` |
| 协议 | OpenAI 兼容（Chat Completions） |
| 模型 ID | 点击「获取模型列表」或「＋ 手动添加」，每行填写一个模型 ID |

![Antigravity 的请求地址、协议和模型列表](/docs/antigravity/desktop-images/7.png)

### 选择默认模型 {#models}

可选模型示例包括 `gemini-4-carbon`、`gemini-4-hydrogen` 和 `gemini-4-neon`。以当前密钥可用的模型为准。点击目标模型右侧的 **默认**，再点击 **保存**，确认 EXAI 显示 **使用中**。

## 5. 重启并验证 EXAI 调用 {#verify}

1. 从系统托盘完全退出 Antigravity，重新打开应用。
2. 在底部模型选择器中选择刚配置的模型，新建对话并发送「只回复 OK」。
3. 打开 [EXAI 使用日志](https://ai.exrobottech.com/usage-logs/common)，核对调用时间、密钥名称和模型，确认请求经过 EXAI。

![Antigravity 选择 Gemini 模型并收到测试回复](/docs/antigravity/desktop-images/8.png)

如果没有看到新模型，先检查 CC Switch 中的供应商状态和协议。Windows 用户还可以在 `%USERPROFILE%\.gemini\config\config.json` 中核对 `gateway` 和 `models`。文件可能包含密钥，请勿公开分享。
