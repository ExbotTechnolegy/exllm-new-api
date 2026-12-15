# Codex 桌面版安装与 EXAI 配置

在 Windows 或 macOS 上，用 CC Switch 把 Codex 桌面版连接到 EXAI。已经装好 Codex 和 CC Switch？直接从[添加 EXAI 供应商](#provider)开始。

**五步完成接入**　[安装 Codex](#install) → [安装 CC Switch](#switch) → [添加 EXAI](#provider) → [重启 Codex](#restart) → [验证调用](#verify)

## 1. 安装 Codex 桌面版 {#install}

打开 [Codex 官网](https://chatgpt.com/codex)，选择与你的操作系统对应的下载按钮。

![Codex 官网的 Windows 下载按钮](/docs/codex/desktop-images/1.jpg)

如果首页按钮没有响应，打开 [Codex 下载页](https://chatgpt.com/zh-Hans-CN/codex/get-started/)，选择 **下载 Windows 版** 或 **下载 macOS 版**。

![Codex 下载页](/docs/codex/desktop-images/2.jpg)

- **Windows**　运行安装程序，按提示完成安装。也可以在 Microsoft Store 搜索 Codex，确认发布者为 OpenAI。
- **macOS**　打开 `.dmg`，将 Codex 拖到「应用程序」中。

首次打开看到欢迎页时，先退出 Codex。完成下面的配置后再启动。如果你已经在用 Codex，建议先备份现有的 `config.toml` 和 `auth.json`。

![Codex 首次启动欢迎页](/docs/codex/desktop-images/3.jpg)

## 2. 安装 CC Switch {#switch}

CC Switch 是第三方配置工具，可以管理 Codex 的供应商、请求地址和密钥。它会写入本机的 Codex 配置文件。请确认信任该工具后再输入密钥。

前往 [CC Switch 发布页](https://github.com/farion1231/cc-switch/releases)，下载适合自己系统的安装包。Windows 可选 `.msi` 或便携版，macOS 选择 `.dmg`。

安装后打开 CC Switch，在左侧选择 **Codex**。只使用一个供应商时，保持默认的 **直连** 模式即可。

## 3. 添加 EXAI 供应商 {#provider}

### 创建自定义配置 {#custom}

在 Codex 供应商列表中，点击右上角的 **＋ 添加供应商**。

![CC Switch 的 Codex 供应商列表](/docs/codex/desktop-images/4.png)

选择 **自定义配置**，手动填写 EXAI 的请求地址和 API Key。

![选择自定义配置](/docs/codex/desktop-images/5.png)

### 填写连接信息 {#settings}

先在[模型广场](https://ai.exrobottech.com/pricing)核对模型 ID 和分组，再[创建对应分组的个人 Key](/docs/start/#create-key)。Codex 使用 Responses 接口，请确认所选模型和分组支持该接口。

![CC Switch 中的 EXAI 自定义配置表单](/docs/codex/desktop-images/6.png)

| 字段 | 填写内容 |
| --- | --- |
| 名称 | `EXAI` |
| 备注 | 可留空 |
| 官网链接 | `https://ai.exrobottech.com` |
| API Key | 粘贴个人密钥，下面的示例使用 `codex-plus` 分组 |
| API 请求地址 | `https://ai.exrobottech.com/v1` |
| 模型列表 | 点击「选择模型」，或点击「手动添加」输入完整模型 ID |
| 默认模型 | 从列表选择，例如 `gpt-6.2-sol` |

点击 **添加**，返回列表后确认 EXAI 卡片显示 **使用中**。如果仍在使用其他供应商，点击 EXAI 卡片上的播放图标切换。

## 4. 重启 Codex 桌面版 {#restart}

完全退出 Codex 后重新打开，让新配置生效。只关闭窗口时，应用可能仍在后台运行。

如果出现登录页，选择 **使用其他方式登录**，按界面提示使用 API Key。不同版本的按钮名称可能略有差异。

![Codex 登录方式选择页](/docs/codex/desktop-images/7.jpg)

## 5. 验证 EXAI 调用 {#verify}

1. 在 Codex 中新建会话，发送「只回复 OK」。
2. 收到回复后，打开 [EXAI 使用日志](https://ai.exrobottech.com/usage-logs/common)，核对调用时间、密钥名称、模型和用量。
3. 确认有对应记录后，也可以在 CC Switch 的「用量统计」中查看消耗。

如果能收到回复，但 EXAI 没有对应记录，请检查 CC Switch 中 EXAI 是否显示「使用中」，然后完全退出 Codex 并新建会话重试。遇到接口报错时，查看[错误码与排查](/docs/api/errors.html)。
