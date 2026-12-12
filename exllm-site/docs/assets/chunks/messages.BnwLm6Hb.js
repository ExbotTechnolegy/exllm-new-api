const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Messages API

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/v1/messages" />

按 Anthropic 消息格式发起请求，在 \`content\` 中读取文本块。

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看调用示例 ↓</a>

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>messages <small>object[]</small><b>REQUIRED</b></dt>
<dd>按顺序传入对话消息。每条消息包含角色 <code>role</code> 和内容 <code>content</code>。示例中用户的角色为 <code>user</code>。</dd>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>模型 ID，示例使用 <code>claude-sonnet-4-6</code>，对应 <code>claude-max-code</code> 分组。</dd>
<dt>max_tokens <small>integer</small><b>REQUIRED</b></dt>
<dd>允许生成的最大 token 数。</dd>
</dl>
</details>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |
| \`Content-Type\` | \`application/json\` |
| \`anthropic-version\` | \`2023-06-01\` |

### 参数说明

下列参数按需使用。实际支持范围取决于模型、分组和接口版本。

| 参数 | 类型 | 使用场景 |
| --- | --- | --- |
| \`system\` | string 或 array | 在请求顶层放系统指令 |
| \`messages[].role\` | string | 使用 \`user\` 和 \`assistant\` 交替组织历史 |
| \`messages[].content\` | string 或 array | 发送文本或模型支持的内容块 |
| \`stop_sequences\` | array | 指定提前结束的字符串 |
| \`tools\` | array | 通过 \`name\`、\`description\` 和 \`input_schema\` 描述工具 |
| \`stream\` | boolean | 使用事件流接收内容块 |

## Responses {#成功响应}

| 字段 | 如何读取 |
| --- | --- |
| \`content[]\` | 遍历所有内容块，拼接 \`type=text\` 的 \`text\` |
| \`stop_reason\` | \`end_turn\` 表示本轮结束，\`max_tokens\` 表示达到预算，\`tool_use\` 表示需要工具返回 |
| \`content[].id\` | 对 \`tool_use\` 块，回传的 \`tool_result.tool_use_id\` 应匹配此值 |
| \`usage\` | 输入、输出和可选的缓存读写量 |

流式请求中，按内容块索引读取 \`content_block_delta\`，只将文本增量拼入显示内容，结束时检查 \`message_stop\` 或错误事件。

### 返回示例 · HTTP 200

~~~json
{
  "content": [
    {
      "type": "text",
      "text": "OK"
    }
  ]
}
~~~

在[模型广场](https://ai.exrobottech.com/pricing)核对模型与分组。调用后可在[使用日志](/start/#usage)核对结果和费用。

示例展示协议格式。此模型与渠道组合尚未完成带 Key 的调用验收。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~bash [cURL]
# 在 Bash 或 Zsh 中输入 claude-max-code 分组的 Key
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl --silent --show-error --fail-with-body --max-time 60 \\
    https://ai.exrobottech.com/v1/messages \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}" \\
    -H 'Content-Type: application/json' \\
    -H 'anthropic-version: 2023-06-01' \\
    -d '{
      "model": "claude-sonnet-4-6",
      "max_tokens": 32,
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

key = getpass("EXAI API Key (claude-max-code): ")
headers = {
    "Authorization": "Bearer " + key,
    "Content-Type": "application/json",
    "anthropic-version": "2023-06-01"
}
payload = {
    "model": "claude-sonnet-4-6",
    "max_tokens": 32,
    "messages": [
        {
            "role": "user",
            "content": "只回复 OK"
        }
    ]
}
request = Request(
    "https://ai.exrobottech.com/v1/messages",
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
