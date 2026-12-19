const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# GPT 生图与编辑

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/v1/images/generations" example="#request-example" />
<strong>把生成图用于视频</strong>　非流式请求加上 <code>X-Temporary-Image-URL: 1</code>，从含图片的 <code>data[].url</code> 读取链接，填入视频请求的 <code>content[].image_url.url</code>。平台临时链接有效期 1 小时，持有链接即可读取。已有上游链接按上游时限使用。若未返回链接，可将原图保存后通过视频接口直传。


用文字生成一张图片，或上传参考图进行编辑。在 [API 密钥](https://ai.exrobottech.com/keys) 中为 OpenAI 选择 **ChatGPT Image - 生图**（<code>chatgpt-image</code>），并确认账号有可用余额。[查看 GPT Image 2 单价](https://ai.exrobottech.com/pricing/gpt-image-2?group=chatgpt-image)。

<span id="_1-生成一张图"></span>

## Request {#请求参数}

<span id="请求体"></span>

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>模型 ID，示例为 <code>gpt-image-2</code>。</dd>
<dt>prompt <small>string</small><b>REQUIRED</b></dt>
<dd>描述要生成的图片。</dd>
</dl>
</details>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |
| \`Content-Type\` | \`application/json\` |

### 参数说明

| 参数 | 类型 | 使用场景 |
| --- | --- | --- |
| \`n\` | integer | 图片张数，默认 \`1\`。 |
| \`size\` | string | 输出尺寸，仅填写该模型支持的值。像素尺寸例如 \`1024x1024\`，中间用小写 \`x\`。 |
| \`quality\` | string | 输出画质，取值取决于所选模型。 |
| \`background\` | string | 背景模式，取值取决于所选模型。 |

<span id="_2-读取图片返回"></span>

## Responses {#成功响应}

| 字段 | 说明 |
| --- | --- |
| \`data\` | 图片结果数组。 |
| \`data[].b64_json\` | 图片的 Base64 数据。 |
| \`data[].url\` | 可能返回的图片下载链接。 |

- 有 <code>data[].b64_json</code> 时，将 Base64 解码为图片文件。可按响应提供的格式或文件内容确认扩展名。
- 有 <code>data[].url</code> 时，下载该链接。若响应中两者都没有，检查错误正文和使用日志。

<span id="http-200-响应示例"></span>

### 返回示例 · HTTP 200

示例中的 Base64 字段来自 EXAI 编辑验收，图片数据已省略。

~~~json
{
  "data": [
    { "b64_json": "<图片的 Base64 数据>" }
  ]
}
~~~

## 上传参考图编辑 {#_3-上传参考图编辑}

<EndpointAddress method="POST" path="/v1/images/edits" example="#edit-example" />

编辑请求使用 <code>multipart/form-data</code>。把文件上传为 <code>image</code>，把模型 ID 和编辑要求分别放在 <code>model</code>、<code>prompt</code> 字段。用 curl 的 <code>--form</code> 时，由 curl 自动生成请求头。

已实测的组合是 <code>gpt-image-2.6-sunburst</code>、单张 WebP 参考图、<code>n=1</code>、<code>size=1024x1024</code>、<code>quality=medium</code>、<code>background=opaque</code>，返回一张 1024×1024 PNG。其他模型、尺寸和参数组合分别核对。

[复制编辑请求和图片保存示例](/usage/images.html#edit)

## 常见错误 {#_4-报错时怎么查}

先看响应的 <code>error.message</code>，核对模型 ID、Key 分组和余额。超时后先查 [使用日志](../../start/#usage)，确认是否已有请求和费用，再决定是否重试。其他错误见 [API 排错](../errors.html)。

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
    'https://ai.exrobottech.com/v1/images/generations' \\
    -H "Authorization: Bearer \${EXAI_API_KEY:?请先输入个人 Key}" \\
    -H 'Content-Type: application/json' \\
    -d '{
  "model": "gpt-image-2",
  "prompt": "生成一张白色桌面上的蓝色陶瓷杯，柔和自然光。",
  "n": 1,
  "size": "1024x1024"
}' \\
    --output gpt-image-result.json || exit 1
  python3 - <<'PYTHON'
import base64
import json
from pathlib import Path
from urllib.request import Request, urlopen

result = json.loads(Path("gpt-image-result.json").read_bytes())
item = (result.get("data") or [{}])[0]
if item.get("b64_json"):
    raw = base64.b64decode(item["b64_json"])
elif item.get("url"):
    with urlopen(item["url"], timeout=60) as download:
        raw = download.read()
else:
    raise SystemExit(result.get("error") or "未返回图片，请检查使用日志")
if raw.startswith(b"\\x89PNG"):
    ext = "png"
elif raw.startswith(b"\\xff\\xd8"):
    ext = "jpg"
elif raw[8:12] == b"WEBP":
    ext = "webp"
else:
    raise SystemExit("无法识别图片格式")
output = Path("gpt-image." + ext)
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
  "model": "gpt-image-2",
  "prompt": "生成一张白色桌面上的蓝色陶瓷杯，柔和自然光。",
  "n": 1,
  "size": "1024x1024"
}
request = Request(
    "https://ai.exrobottech.com/v1/images/generations",
    data=json.dumps(payload).encode(),
    headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
)
try:
    with urlopen(request, timeout=180) as response:
        result = json.load(response)
except HTTPError as error:
    raise SystemExit(error.read().decode(errors="replace")) from None
item = (result.get("data") or [{}])[0]
if item.get("b64_json"):
    raw = base64.b64decode(item["b64_json"])
elif item.get("url"):
    with urlopen(item["url"], timeout=60) as download:
        raw = download.read()
else:
    raise SystemExit(result.get("error") or "未返回图片，请检查使用日志")
if raw.startswith(b"\\x89PNG"):
    ext = "png"
elif raw.startswith(b"\\xff\\xd8"):
    ext = "jpg"
elif raw[8:12] == b"WEBP":
    ext = "webp"
else:
    raise SystemExit("无法识别图片格式")
output = Path("gpt-image." + ext)
output.write_bytes(raw)
print("图片已保存到", output.resolve())
~~~

:::

任选一个示例运行一次，按提示输入 EXAI API Key。两种方式均需 Python 3，图片会保存到当前目录。cURL 示例在 Bash 或 Zsh 中运行，另存原始响应到 <code>gpt-image-result.json</code>。

### 编辑示例 {#edit-example}

将参考图保存为 \`cup.webp\`，使用支持编辑的个人 Key。

~~~bash
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXAI_API_KEY || exit 1
  printf '\\n'
  curl -sS --fail-with-body https://ai.exrobottech.com/v1/images/edits \\
    -H "Authorization: Bearer \${EXAI_API_KEY:?请先输入个人 Key}" \\
    -F 'model=gpt-image-2.6-sunburst' -F 'image=@cup.webp' \\
    -F 'prompt=将杯子改成蓝色' -F 'size=1024x1024' -F 'n=1' \\
    -F 'quality=medium' -F 'background=opaque' -o edit-result.json
)
~~~

</aside>
</div>
`;export{n as default};
