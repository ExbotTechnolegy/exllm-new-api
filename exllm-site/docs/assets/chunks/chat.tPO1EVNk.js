const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Chat Completions API

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/v1/chat/completions" />

传入对话历史，生成下一条助手回复。

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看调用示例 ↓</a>

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>messages <small>object[]</small><b>REQUIRED</b></dt>
<dd>按时间顺序传入对话消息。<p>下面列出文本消息中的角色和内容。</p><MessageRoles /></dd>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>模型 ID，示例使用 <code>gpt-5.6-sol</code>，对应 <code>codex-plus</code> 分组。</dd>
</dl>
</details>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |
| \`Content-Type\` | \`application/json\` |

### 参数说明

下列参数按需使用。实际支持范围取决于模型、分组和接口版本。

| 参数 | 类型 | 使用场景 |
| --- | --- | --- |
| \`stream\` | boolean | 设为 \`true\` 后按事件读取，见[流式输出](/usage/stream.html) |
| \`stream_options.include_usage\` | boolean | 支持时随流返回用量，需同时开启流式 |
| \`temperature\` | number | 调整采样随机性，部分推理模型仅接受默认值 |
| \`max_completion_tokens\` | integer | 限制生成预算。旧模型可能使用 \`max_tokens\`，按能力选用其中一个 |
| \`reasoning_effort\` | string | 设置[推理强度](/usage/reasoning.html) |
| \`response_format\` | object | 控制输出格式，见 [JSON 输出](/usage/json.html) |
| \`tools\`、\`tool_choice\` | array、string 或 object | 声明可用工具及调用策略，见[工具调用](/usage/tools.html) |

需要连续追问时，把此前的助手回复追加到消息数组，见[多轮对话](/usage/dialogue.html)。

## Responses {#成功响应}

| 字段 | 如何读取 |
| --- | --- |
| \`choices[].message.content\` | 普通文本回答。调用工具时可能为空 |
| \`choices[].message.tool_calls\` | 函数名称、参数字符串和调用 ID |
| \`choices[].finish_reason\` | \`stop\` 表示正常停止，\`length\` 表示达到长度限制，\`tool_calls\` 表示等待工具结果 |
| \`usage\` | 输入、输出及可能的[缓存命中量](/usage/cache.html) |
| \`choices[].delta\` | 仅流式响应按片段读取 |

### 返回示例 · HTTP 200

~~~json
{
  "choices": [
    {
      "message": {
        "role": "assistant",
        "content": "OK"
      }
    }
  ]
}
~~~

在[模型广场](https://ai.exrobottech.com/pricing)核对模型与分组。调用后可在[使用日志](/start/#usage)核对结果和费用。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~bash [cURL]
# 在 Bash 或 Zsh 中输入 codex-plus 分组的 Key
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl --silent --show-error --fail-with-body --max-time 60 \\
    https://ai.exrobottech.com/v1/chat/completions \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}" \\
    -H 'Content-Type: application/json' \\
    -d '{
      "model": "gpt-5.6-sol",
      "messages": [
        {
          "role": "user",
          "content": "只回复 OK"
        }
      ]
    }'
)
~~~

~~~python [Python]
import json
from getpass import getpass
from urllib.request import Request, urlopen

key = getpass("EXAI API Key (codex-plus): ")
headers = {
    "Authorization": "Bearer " + key,
    "Content-Type": "application/json"
}
payload = {
    "model": "gpt-5.6-sol",
    "messages": [
        {
            "role": "user",
            "content": "只回复 OK"
        }
    ]
}
request = Request(
    "https://ai.exrobottech.com/v1/chat/completions",
    headers=headers,
    data=json.dumps(payload).encode(),
)
with urlopen(request, timeout=60) as response:
    print(json.load(response))
~~~

:::

</aside>
</div>
`;export{n as default};
