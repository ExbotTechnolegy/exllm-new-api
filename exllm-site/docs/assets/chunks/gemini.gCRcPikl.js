const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Gemini generateContent

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/v1beta/models/{model}:generateContent" example="#request-example" />

示例使用 \`gemini\` 分组的 \`gemini-4-neon\` 发送一条文本消息。先用[模型列表](./gemini-models/)核对当前 Key 可见的 ID。要输出图片请看 [Gemini 生图](./gemini-image/)。

## 请求格式

| 参数 | 位置 | 用法 |
| --- | --- | --- |
| \`{model}\` | URL | 必填。替换为模型 ID，不带花括号 |
| \`x-goog-api-key\` | 请求头 | 必填。直接填写个人 Key |
| \`Content-Type\` | 请求头 | \`application/json\` |
| \`contents\` | 请求体 | 消息数组，按对话顺序发送 |
| \`contents[].role\` | 消息 | 用户为 \`user\`，历史回复为 \`model\` |
| \`contents[].parts\` | 消息 | 文本用 \`text\`，图片输入见[图片理解](/usage/vision.html) |
| \`generationConfig\` | 请求体 | 可选，模型支持时指定温度或输出上限 |

## 成功响应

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
