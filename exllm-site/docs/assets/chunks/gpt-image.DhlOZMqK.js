const e=`---
aside: false
pageClass: api-reference-page
---

<div class="endpoint-heading">

# GPT 生图与编辑

<CopyApiMarkdown />
</div>


用文字生成一张图片，或上传参考图进行编辑。先创建一个分组为 **ChatGPT Image - 生图**（<code>chatgpt-image</code>）的 [EXAI API Key](https://ai.exrobottech.com/keys)，并确认账号有可用余额。[查看 GPT Image 2 单价](https://ai.exrobottech.com/pricing/gpt-image-2?group=chatgpt-image)。

## 1. 生成一张图

<EndpointAddress method="POST" path="/v1/images/generations" example="#curl-示例" />

<div class="api-reference">
<div class="api-reference-grid">
<section class="api-reference-fields" aria-label="请求和响应字段">

### 请求头

| 请求头 | 必填 | 值 |
| --- | --- | --- |
| \`Authorization\` | 是 | \`Bearer <EXAI API Key>\` |
| \`Content-Type\` | 是 | \`application/json\` |

### 请求体

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| \`model\` | 字符串 | 是 | 模型 ID，示例用 \`gpt-image-2\`。可在 [该分组的模型列表](https://ai.exrobottech.com/pricing?group=chatgpt-image) 核对。 |
| \`prompt\` | 字符串 | 是 | 想生成什么图，写在这里。 |
| \`n\` | 整数 | 否 | 图片张数，默认 \`1\`。 |
| \`size\` | 字符串 | 否 | 输出尺寸，仅填写该模型支持的值。像素尺寸例如 \`1024x1024\`，中间用小写 \`x\`。 |
| \`quality\` | 字符串 | 否 | 输出画质，取值取决于所选模型。 |
| \`background\` | 字符串 | 否 | 背景模式，取值取决于所选模型。 |

### 2. 读取图片返回 {#_2-读取图片返回}

| 字段 | 说明 |
| --- | --- |
| \`data\` | 图片结果数组。 |
| \`data[].b64_json\` | 图片的 Base64 数据。 |
| \`data[].url\` | 可能返回的图片下载链接。 |

- 有 <code>data[].b64_json</code> 时，将 Base64 解码为图片文件。可按响应提供的格式或文件内容确认扩展名。
- 有 <code>data[].url</code> 时，下载该链接。若响应中两者都没有，检查错误正文和使用日志。

</section>
<aside class="api-reference-examples" aria-label="请求和响应示例">

### 请求示例 {#curl-示例}

运行后按提示输入 Key。成功响应会保存到 \`gpt-image-result.json\`。

::: code-group

~~~bash [cURL]
(
  printf '请输入 EXAI API Key：'
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'

  curl --silent --show-error --fail-with-body --max-time 180 \\
    https://ai.exrobottech.com/v1/images/generations \\
    -H "Authorization: Bearer \${EXBOT_API_KEY:?请先输入个人 Key}" \\
    -H 'Content-Type: application/json' \\
    -d '{"model":"gpt-image-2","prompt":"白色桌面上的蓝色陶瓷杯，柔和自然光。","n":1}' \\
    --output gpt-image-result.json
)
~~~

~~~python [Python]
import getpass
import json
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

key = getpass.getpass("请输入 EXAI API Key：")
payload = {
    "model": "gpt-image-2",
    "prompt": "白色桌面上的蓝色陶瓷杯，柔和自然光。",
    "n": 1,
}
request = Request(
    "https://ai.exrobottech.com/v1/images/generations",
    data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
    headers={
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    },
    method="POST",
)

try:
    with urlopen(request, timeout=180) as result:
        Path("gpt-image-result.json").write_bytes(result.read())
except HTTPError as error:
    raise SystemExit(error.read().decode("utf-8", errors="replace")) from None
~~~

:::

### HTTP 200 响应示例

示例中的 Base64 字段来自 EXAI 编辑验收，图片数据已省略。

~~~json
{
  "data": [
    { "b64_json": "<图片的 Base64 数据>" }
  ]
}
~~~

</aside>
</div>
</div>

## 3. 上传参考图编辑

<code>POST /v1/images/edits</code> 使用 <code>multipart/form-data</code>。把文件上传为 <code>image</code>，把模型 ID 和编辑要求分别放在 <code>model</code>、<code>prompt</code> 字段。用 curl 的 <code>--form</code> 时，由 curl 自动生成请求头。

已实测的组合是 <code>gpt-image-2.6-sunburst</code>、单张 WebP 参考图、<code>n=1</code>、<code>size=1024x1024</code>、<code>quality=medium</code>、<code>background=opaque</code>，返回一张 1024×1024 PNG。其他模型、尺寸和参数组合分别核对。

[复制编辑请求和图片保存示例](/usage/images.html#edit)

## 4. 报错时怎么查

先看响应的 <code>error.message</code>，核对模型 ID、Key 分组和余额。超时后先查 [使用日志](../../start/#usage)，确认是否已有请求和费用，再决定是否重试。其他错误见 [API 排错](../errors.html)。

通过 API 调用按模型与分组计费。控制台生图的试用规则以工作台页面显示为准。
`;export{e as default};
