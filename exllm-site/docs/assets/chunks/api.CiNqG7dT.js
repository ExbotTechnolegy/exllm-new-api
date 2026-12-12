const e=`<script setup>
import CopyApiMarkdown from '../.vitepress/theme/CopyApiMarkdown.vue'
import { onMounted } from 'vue'
import { withBase } from 'vitepress'
onMounted(() => {
  const target = { '#first-call': 'chat.html', '#_2': 'chat.html', '#openai-responses': 'responses.html', '#anthropic-messages': 'messages.html', '#_5': 'errors.html', '#_4': 'gpt-image/' }[location.hash]
  if (target) location.replace(withBase('/api/' + target))
})
<\/script>

<div class="quickstart-heading">

# 首次调用 API

<CopyApiMarkdown />
</div>

<span id="prepare"></span>用个人 API Key 发送一条消息，让模型回复 \`OK\`。下面以 OpenAI 格式为例。使用其他接口时，请查看 [Claude 消息](./messages.md) 或 [Gemini 原生接口](./gemini.md)。

| PARAM | VALUE |
| --- | --- |
| base_url (OpenAI) | \`https://ai.exrobottech.com/v1\` |
| base_url (Anthropic) | \`https://ai.exrobottech.com\` |
| api_key | [创建个人 API Key](https://ai.exrobottech.com/keys) |
| model | \`gpt-5.6-sol\`<br>分组 \`codex-plus\` |

<p class="model-note">创建 Key 时请选择与模型对应的分组。其他模型的 ID、分组和价格可在<a href="https://ai.exrobottech.com/pricing">模型广场</a>查看。</p>

## 接入 Agent 工具 {#tools}

使用 [Claude Code](/claude/)、[Codex CLI](/codex/)、[Gemini CLI](/gemini/) 或[其他客户端](/clients/)时，按对应教程配置网关地址、密钥和模型。

也可以在[简易配置](/)中选择操作系统和客户端，查看适合你的安装步骤。

## 调用对话 API {#request}

下面的示例通过 [Chat Completions](./chat.html) 发送一条消息，要求模型只回复 \`OK\`。使用 Anthropic 格式时，请查看 [Messages API](./messages.html)。

在 Bash 或 Zsh 中运行一组命令，按提示粘贴个人 Key 并回车。终端会隐藏输入的密钥。

::: code-group

~~~bash [cURL]
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl --silent --show-error --fail-with-body \\
    https://ai.exrobottech.com/v1/chat/completions \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}" \\
    -H 'Content-Type: application/json' \\
    -d '{
      "model": "gpt-5.6-sol",
      "messages": [{"role": "user", "content": "只回复 OK"}]
    }'
)
~~~

~~~bash [Python 3]
python3 - <<'PYTHON'
from getpass import getpass
import json
from urllib.request import Request, urlopen

key = getpass("EXAI API Key: ")
request = Request(
    "https://ai.exrobottech.com/v1/chat/completions",
    headers={
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
    },
    data=json.dumps({
        "model": "gpt-5.6-sol",
        "messages": [{"role": "user", "content": "只回复 OK"}],
    }).encode(),
)
with urlopen(request, timeout=60) as response:
    print(json.load(response)["choices"][0]["message"]["content"])
PYTHON
~~~

~~~bash [Node.js 18+]
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  export EXBOT_API_KEY
  printf '\\n'
  node --input-type=module <<'NODE'
const response = await fetch("https://ai.exrobottech.com/v1/chat/completions", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.EXBOT_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: "gpt-5.6-sol",
    messages: [{ role: "user", content: "只回复 OK" }],
  }),
});
if (!response.ok) throw new Error(await response.text());
const result = await response.json();
console.log(result.choices[0].message.content);
NODE
)
~~~

:::

<p id="result"><strong>查看回复和费用</strong></p>

Python 和 Node.js 会直接打印回复。用 cURL 时，在返回的 JSON 里找到 \`choices[0].message.content\`。成功响应的关键部分如下。

~~~json
{
  "choices": [
    { "message": { "role": "assistant", "content": "OK" } }
  ]
}
~~~

到[使用日志](/start/#usage)核对模型、用量和费用。如果请求失败，按[错误码](./errors.html)排查。

继续尝试[多轮对话](/usage/dialogue.html)或[流式输出](/usage/stream.html)。已有项目可以直接查看[迁移指南](/manual/migrate.html)。
`;export{e as default};
