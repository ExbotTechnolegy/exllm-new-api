# Claude 桌面版接入 EXAI

这篇教程以 Windows 为例，用 CC Switch 为 Claude 桌面版配置 EXAI。使用终端的读者请看 [Claude Code](/docs/claude/)。

[安装 Claude](#install) → [安装 CC Switch](#switch) → [添加 EXAI](#provider) → [验证调用](#verify)

## 1. 安装 Claude 桌面版 {#install}

打开 [Claude 官方下载页](https://claude.com/download)，点击 **Download for Windows**。如果电脑使用 ARM 处理器，选择 **Windows (arm64)**。

![Claude 官网的 Windows 下载入口](/docs/claude/desktop-images/1.jpg)

运行安装包，按提示完成安装。首次启动时可以先退出 Claude，配置好 EXAI 后再打开。

## 2. 安装 CC Switch {#switch}

从 [CC Switch 发布页](https://github.com/farion1231/cc-switch/releases) 下载 Windows 安装包。已安装的用户可以直接打开应用。

CC Switch 是第三方工具，会把网关地址、密钥和模型列表写入本机配置。请确认信任该工具后再输入密钥。

## 3. 添加 EXAI 供应商 {#provider}

### 选择 Claude Desktop {#client}

在左侧选择 **Claude Desktop（Claude 桌面版）**，点击右上角的 **＋ 添加供应商**，选择 **自定义配置**。左侧的 Claude Code 用于命令行客户端。

![CC Switch 中 Claude Desktop 的供应商列表](/docs/claude/desktop-images/2.png)

### 填写连接信息 {#settings}

在[模型广场](https://ai.exrobottech.com/pricing)确认模型支持 Anthropic Messages，然后[创建同一分组的个人 API Key](/docs/start/#create-key)。

| 字段 | 填写内容 |
| --- | --- |
| 名称 | `EXAI` |
| 官网链接 | `https://ai.exrobottech.com` |
| API Key | 示例使用 `claude-max-code` 或 `claude-aws` 分组的个人密钥 |
| 请求地址 | `https://ai.exrobottech.com/v1` |
| 接入方式 | 直连 |
| 模型列表 | 点击「获取模型列表」，再逐行添加模型 |

这里填写的是 CC Switch 的 Claude Desktop 请求地址。填到 `/v1` 为止，无需追加斜杠或 `/messages`。

![Claude Desktop 供应商的请求地址和直连设置](/docs/claude/desktop-images/3.png)

### 逐个添加模型 {#models}

点击 **获取模型列表**。看到获取成功的提示后，点击 **＋ 添加模型** 新增一行。可选模型数量取决于当前密钥。

![获取模型列表后添加模型行](/docs/claude/desktop-images/4.png)

打开行尾下拉框，搜索并选择模型，例如 `claude-sonnet-5-5`。需要其他模型时，重复上述操作。只有在模型和分组都支持时才勾选 **1M**。

![在下拉框中搜索并选择 Claude 模型](/docs/claude/desktop-images/5.png)

点击 **保存**，回到列表确认 EXAI 显示 **使用中**。打开 Claude 桌面版。如果仍显示旧模型，从系统托盘完全退出后重新打开。

## 4. 验证 EXAI 调用 {#verify}

选择刚添加的模型，新建对话并发送「只回复 OK」。

![Claude 桌面版中的测试对话](/docs/claude/desktop-images/6.png)

打开 [EXAI 使用日志](https://ai.exrobottech.com/usage-logs/common)，核对请求时间、密钥名称和模型。模型对自身身份的描述无法证明请求经过了哪个网关。

如果没有对应记录，检查供应商是否启用、密钥分组和请求地址是否正确。Windows 用户还可以在 `%LOCALAPPDATA%\Claude-3p\configLibrary` 目录中的 JSON 文件里核对 `inferenceGatewayBaseUrl` 和 `inferenceModels`。请勿公开包含密钥的配置文件。
