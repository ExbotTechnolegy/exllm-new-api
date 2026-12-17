const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Gemini generateContent

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/v1beta/models/gemini-4-neon:generateContent" example="#request-example" />

示例使用 \`gemini\` 分组的 \`gemini-4-neon\` 发送一条文本消息。先用[模型列表](./gemini-models/)核对当前 Key 可见的 ID。要输出图片请看 [Gemini 生图](./gemini-image/)。

<span id="请求格式"></span>

## Request {#请求参数}

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>contents <small>object[]</small><b>REQUIRED</b></dt>
<dd>按对话顺序传入消息。</dd>
<dt>contents[].role <small>string</small></dt>
<dd>用户为 <code>user</code>，历史回复为 <code>model</code>。</dd>
<dt>contents[].parts <small>object[]</small><b>REQUIRED</b></dt>
<dd>文本使用 <code>text</code>，图片输入见<a href="/docs/usage/vision.html">图片理解</a>。</dd>
<dt>generationConfig <small>object</small></dt>
<dd>按模型能力设置温度或输出上限。</dd>
</dl>
</details>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`x-goog-api-key\` | \`<个人 Key>\` |
| \`Content-Type\` | \`application/json\` |

切换模型时，替换路径中的 \`gemini-4-neon\`。

## Responses {#成功响应}

### 返回示例 · HTTP 200

~~~json
{
  "candidates": [{
    "content": {"role":"model","parts":[{"text":"OK"}]},
    "finishReason":"STOP"
  }]
}
~~~

按顺序读取 \`candidates[].content.parts[]\` 内的文本项。若候选为空，检查 \`promptFeedback\`。若回答中断，查看 \`finishReason\`。有 \`usageMetadata\` 时可以[核对用量](/models/tokens.html)。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~bash [cURL]
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl -sS --fail-with-body --max-time 60 \\
    'https://ai.exrobottech.com/v1beta/models/gemini-4-neon:generateContent' \\
    -H "x-goog-api-key: \${EXBOT_API_KEY}" \\
    -H 'Content-Type: application/json' \\
    -d '{"contents":[{"role":"user","parts":[{"text":"只回复 OK"}]}]}'
)
~~~

~~~python [Python]
import json
from getpass import getpass
from urllib.request import Request, urlopen

url = "https://ai.exrobottech.com/v1beta/models/gemini-4-neon:generateContent"
body = {"contents": [{"role": "user", "parts": [{"text": "只回复 OK"}]}]}
req = Request(url, data=json.dumps(body).encode(), headers={
    "x-goog-api-key": getpass("EXAI API Key: "),
    "Content-Type": "application/json",
})
with urlopen(req, timeout=60) as response:
    result = json.load(response)
for candidate in result.get("candidates", []):
    for part in candidate.get("content", {}).get("parts", []):
        if "text" in part:
            print(part["text"])
~~~

:::

</aside>
</div>
`;export{n as default};
