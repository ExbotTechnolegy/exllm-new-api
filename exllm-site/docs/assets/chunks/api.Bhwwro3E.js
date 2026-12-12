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

准备一把个人 Key，发一条消息，看到 \`OK\` 就完成了第一次调用。

## 1. 准备密钥和模型 {#prepare}

打开[控制台 → API 密钥](https://ai.exrobottech.com/keys)，创建个人 Key。为下面的示例选择 \`codex-plus\` 分组。

| 接入参数 | 示例值 |
| --- | --- |
| 网关地址 | \`https://ai.exrobottech.com/v1\` |
| 模型 ID | \`gpt-5.6-sol\` |

## 2. 发送一条消息 {#request}

在 Bash 或 Zsh 中复制并运行一组命令。按提示粘贴 Key，然后按回车。输入时终端会隐藏密钥。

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

## 3. 查看回复和费用 {#result}

Python 和 Node.js 会直接打印回复。用 cURL 时，在返回的 JSON 里找到 \`choices[0].message.content\`。成功响应的关键部分如下。

~~~json
{
  "choices": [
    { "message": { "role": "assistant", "content": "OK" } }
  ]
}
~~~

到[使用日志](/start/#usage)核对模型、用量和费用。如果请求失败，按[错误码](./errors.html)排查。

## 接入编程工具 {#tools}

按你使用的工具查看配置步骤：[Claude Code](/claude/)、[Codex CLI](/codex/) 或 [Gemini CLI](/gemini/)。
`;export{e as default};
