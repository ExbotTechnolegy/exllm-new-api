const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Gemini 生图

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/v1beta/models/gemini-3.1-flash-image:generateContent" example="#request-example" />
<strong>把生成图用于视频</strong>　非流式请求加上 <code>X-Temporary-Image-URL: 1</code>，从含图片的 <code>candidates[].content.parts[].temporary_url</code> 读取链接，填入视频请求的 <code>content[].image_url.url</code>。平台临时链接有效期 1 小时，持有链接即可读取。已有上游链接按上游时限使用。若未返回链接，可将原图保存后通过视频接口直传。


通过 Gemini 原生接口请求图片。在 [API 密钥](https://ai.exrobottech.com/keys) 中为 Gemini 选择 **Gemini-生图**（<code>gemini-image</code>），并确认账号有可用余额。

<span id="_1-生成一张图"></span>

## Request {#请求参数}

<span id="请求体"></span>

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>contents <small>object[]</small><b>REQUIRED</b></dt>
<dd>在 <code>parts[].text</code> 中描述要生成的图片。</dd>
<dt>generationConfig.responseModalities <small>string[]</small></dt>
<dd>示例使用 <code>["IMAGE"]</code> 请求图片输出。</dd>
<dt>generationConfig.candidateCount <small>integer</small></dt>
<dd>示例请求 1 个结果。</dd>
<dt>generationConfig.imageConfig.imageSize <small>string</small></dt>
<dd>示例使用 <code>1K</code>。</dd>
</dl>
</details>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`x-goog-api-key\` | \`<个人 Key>\` |
| \`Content-Type\` | \`application/json\` |

### 模型

切换模型时替换地址中的 \`gemini-3.1-flash-image\`。

| 模型 | 价格 |
| --- | --- |
| <code>gemini-3.1-flash-image</code> | [查看 Flash Image 单价](https://ai.exrobottech.com/pricing/gemini-3.1-flash-image?group=gemini-image) |
| <code>gemini-3-pro-image</code> | [查看 Pro Image 单价](https://ai.exrobottech.com/pricing/gemini-3-pro-image?group=gemini-image) |
| <code>gemini-nano-banana-2.1</code> | [查看 Nano Banana 2.1 单价](https://ai.exrobottech.com/pricing/gemini-nano-banana-2.1?group=gemini-image) |
| <code>gemini-nano-banana-3</code> | [查看 Nano Banana 3 单价](https://ai.exrobottech.com/pricing/gemini-nano-banana-3?group=gemini-image) |

<span id="_2-读取图片返回"></span>

## Responses {#成功响应}

遍历 <code>candidates[].content.parts[]</code>，找到包含 <code>inlineData</code> 的图片项。响应示例中的图片数据已省略。

按 <code>inlineData.mimeType</code> 选择文件扩展名，解码 <code>inlineData.data</code> 保存图片。HTTP 200 时也可能只有文字或没有图片项，请检查各个 <code>parts</code> 和结束原因。

<span id="http-200-示例"></span>

### 返回示例 · HTTP 200

~~~json
{
  "candidates": [
    {
      "content": {
        "role": "model",
        "parts": [
          { "inlineData": { "mimeType": "image/png", "data": "<图片的 Base64 数据>" } }
        ]
      }
    }
  ]
}
~~~

## 常见错误 {#_3-报错时怎么查}

模型不可用时，核对 URL 里的模型 ID、Key 分组和余额。超时时先查 [使用日志](../../start/#usage)，确认是否已有请求和费用，再决定是否重试。其他错误见 [API 排错](../errors.html)。

通过 API 调用按模型与分组计费。控制台生图的试用规则以工作台页面显示为准。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

<span id="请求示例"></span>

<span id="curl-示例"></span>

::: code-group

~~~bash [cURL]
(
  printf '请输入 EXAI API Key：'
  IFS= read -r -s EXAI_API_KEY || exit 1
  printf '\\n'
  curl --silent --show-error --fail-with-body --max-time 180 \\
    'https://ai.exrobottech.com/v1beta/models/gemini-3.1-flash-image:generateContent' \\
    -H "x-goog-api-key: \${EXAI_API_KEY:?请先输入个人 Key}" \\
    -H 'Content-Type: application/json' \\
    -d '{
  "contents": [
    {
      "role": "user",
      "parts": [
        {
          "text": "生成一张白色桌面上的蓝色陶瓷杯，柔和自然光。"
        }
      ]
    }
  ],
  "generationConfig": {
    "responseModalities": [
      "IMAGE"
    ],
    "candidateCount": 1,
    "imageConfig": {
      "imageSize": "1K"
    }
  }
}' \\
    --output gemini-image-result.json || exit 1
  python3 - <<'PYTHON'
import base64
import json
from pathlib import Path
from urllib.request import Request, urlopen

result = json.loads(Path("gemini-image-result.json").read_bytes())
images = (
    part["inlineData"]["data"]
    for candidate in result.get("candidates", [])
    for part in candidate.get("content", {}).get("parts", [])
    if part.get("inlineData", {}).get("mimeType", "").startswith("image/")
    and part["inlineData"].get("data")
)
encoded = next(images, None)
if not encoded:
    raise SystemExit(result.get("error") or "未返回图片，请查看 candidates 中的 finishReason")
raw = base64.b64decode(encoded)
if raw.startswith(b"\\x89PNG"):
    ext = "png"
elif raw.startswith(b"\\xff\\xd8"):
    ext = "jpg"
elif raw[8:12] == b"WEBP":
    ext = "webp"
else:
    raise SystemExit("无法识别图片格式")
output = Path("gemini-image." + ext)
output.write_bytes(raw)
print("图片已保存到", output.resolve())
PYTHON
)
~~~

~~~python [Python]
import getpass
from urllib.error import HTTPError
import base64
import json
from pathlib import Path
from urllib.request import Request, urlopen

key = getpass.getpass("请输入 EXAI API Key：").strip()
payload = {
  "contents": [
    {
      "role": "user",
      "parts": [
        {
          "text": "生成一张白色桌面上的蓝色陶瓷杯，柔和自然光。"
        }
      ]
    }
  ],
  "generationConfig": {
    "responseModalities": [
      "IMAGE"
    ],
    "candidateCount": 1,
    "imageConfig": {
      "imageSize": "1K"
    }
  }
}
request = Request(
    "https://ai.exrobottech.com/v1beta/models/gemini-3.1-flash-image:generateContent",
    data=json.dumps(payload).encode(),
    headers={"x-goog-api-key": "" + key, "Content-Type": "application/json"},
)
try:
    with urlopen(request, timeout=180) as response:
        result = json.load(response)
except HTTPError as error:
    raise SystemExit(error.read().decode(errors="replace")) from None
images = (
    part["inlineData"]["data"]
    for candidate in result.get("candidates", [])
    for part in candidate.get("content", {}).get("parts", [])
    if part.get("inlineData", {}).get("mimeType", "").startswith("image/")
    and part["inlineData"].get("data")
)
encoded = next(images, None)
if not encoded:
    raise SystemExit(result.get("error") or "未返回图片，请查看 candidates 中的 finishReason")
raw = base64.b64decode(encoded)
if raw.startswith(b"\\x89PNG"):
    ext = "png"
elif raw.startswith(b"\\xff\\xd8"):
    ext = "jpg"
elif raw[8:12] == b"WEBP":
    ext = "webp"
else:
    raise SystemExit("无法识别图片格式")
output = Path("gemini-image." + ext)
output.write_bytes(raw)
print("图片已保存到", output.resolve())
~~~

:::

任选一个示例运行一次，按提示输入 EXAI API Key。两种方式均需 Python 3，图片会保存到当前目录。cURL 示例在 Bash 或 Zsh 中运行，另存原始响应到 <code>gemini-image-result.json</code>。

</aside>
</div>
`;export{n as default};
