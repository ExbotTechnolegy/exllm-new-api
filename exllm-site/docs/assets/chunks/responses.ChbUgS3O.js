const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Responses API

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/v1/responses" />

通过 \`input\` 提交输入，从 \`output\` 中读取模型的回复。

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看调用示例 ↓</a>

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>input <small>string | array</small></dt>
<dd>输入内容，示例传入一段文本。</dd>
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
| \`instructions\` | string | 补充本轮任务要求 |
| \`max_output_tokens\` | integer | 限制本轮输出预算 |
| \`reasoning.effort\` | string | 模型支持的推理强度 |
| \`tools\` | array | 声明工具，参数格式以 Responses 协议为准 |
| \`stream\` | boolean | 设为 \`true\` 后读取带事件类型的流 |

在客户端切换前，先核对目标分组是否开放 Responses。仅在广场看到 Chat 标记时，请先向平台确认。

## Responses {#成功响应}

| 字段 | 如何读取 |
| --- | --- |
| \`id\`、\`status\` | 响应标识和状态。状态为 \`incomplete\` 时可检查 \`incomplete_details\` |
| \`output[]\` | 遍历 \`type=message\` 的项目，再读取 \`content[]\` 内 \`type=output_text\` 的 \`text\` |
| \`output[].call_id\` | 工具调用项的标识，回传结果时使用 |
| \`usage\` | 查看输入与输出量 |

流式请求中，从 \`response.output_text.delta\` 事件读取文本增量，检查 \`response.completed\`、\`response.failed\` 或 \`response.incomplete\` 等结束事件。

### 返回示例 · HTTP 200

~~~json
{
  "output": [
    {
      "type": "message",
      "content": [
        {
          "type": "output_text",
          "text": "OK"
        }
      ]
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
# 在 Bash 或 Zsh 中输入 codex-plus 分组的 Key
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl --silent --show-error --fail-with-body --max-time 60 \\
    https://ai.exrobottech.com/v1/responses \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}" \\
    -H 'Content-Type: application/json' \\
    -d '{
      "model": "gpt-5.6-sol",
      "input": "只回复 OK"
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
    "input": "只回复 OK"
}
request = Request(
    "https://ai.exrobottech.com/v1/responses",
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
