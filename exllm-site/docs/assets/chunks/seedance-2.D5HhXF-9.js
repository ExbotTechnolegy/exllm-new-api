const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Seedance 2.0 系列

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" example="#request-example" />
<strong>本地图片直传</strong>　使用 <code>multipart/form-data</code>，由 cURL 自动设置请求头。<br><code style="white-space:pre-wrap;overflow-wrap:anywhere">curl https://ai.exrobottech.com/api/v1/video/generation -H "Authorization: Bearer $API_KEY" -F "model=volc05/seedance-2-0-tj" -F "prompt=镜头缓慢推进" -F "image=@photo.png"</code><br><code>image</code> 或 <code>first_frame</code> 指定首帧，可再传 <code>last_frame</code>。多图参考时改为重复传 <code>reference_image</code>，与首尾帧互斥。单图小于 30 MB，每次最多 32 个文件，同时受模型张数和请求体大小限制。HappyWan 和 Prime 必须提供提示词，平台为上传图片生成有效期 1 小时的临时链接供上游读取。<br><strong>复用生图结果</strong>　非流式生图加请求头 <code>X-Temporary-Image-URL: 1</code>，将 GPT 图片的 <code>data[0].url</code> 或 Gemini 图片部分的 <code>temporary_url</code> 填入下方 JSON 的 <code>content[].image_url.url</code>。持有临时链接即可读取图片。


默认示例使用 Seedance 2.0 文生视频。使用 Fast 或 Mini 时替换 \`model\`。也可传入首帧和尾帧控制画面过渡。

## Request {#请求参数}

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>选择下方模型 ID。</dd>
<dt>content <small>object[]</small><b>REQUIRED</b></dt>
<dd>传入文本描述及可选的素材。</dd>
<dt>duration <small>integer</small><b>REQUIRED</b></dt>
<dd>显式填写视频时长，单位为秒。</dd>
</dl>
</details>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |
| \`Content-Type\` | \`application/json\` |

### 参数说明

| 版本 | model | resolution |
| --- | --- | --- |
| 2.0 | \`volc05/seedance-2-0-tj\` | \`480p\`、\`720p\`、\`1080p\`、\`4k\` |
| Fast | \`volc05/seedance-2-0-fast-tj\` | \`480p\`、\`720p\` |
| Mini | \`volc05/seedance-2-0-mini-tj\` | \`480p\`、\`720p\` |

### 首帧与尾帧

\`duration\` 填 4–15 的整数秒数。首帧用 \`first_frame\`，尾帧用 \`last_frame\`。两张图尽量保持相同宽高比，避免尾帧被裁剪。

只有一张图时，用「首帧」示例。想改成纯文字生成，保留 \`text\` 一项即可。

<span id="提交与查结果"></span>

## Responses {#成功响应}

| 字段 | 如何读取 |
| --- | --- |
| \`data.task_id\` | 查询任务时使用的 ID。 |
| \`data.task_status\` | \`queued\` 表示排队中，\`succeeded\` 表示生成完成。 |
| \`data.urls\` | 任务完成后，从第一个地址下载视频。 |

### 返回示例 · HTTP 200

~~~json
{
  "code": 200,
  "message": "success",
  "request_id": "req_example",
  "data": {
    "task_id": "task_example",
    "task_status": "queued",
    "urls": [],
    "usage": {},
    "expired": ""
  }
}
~~~

### 查询结果

1. 在[控制台](https://ai.exrobottech.com/keys)创建「视频模型」分组的个人 Key。
2. 选择 cURL 或 Python 运行一次，输入个人 Key。默认示例用文字生成 5 秒视频。
3. 复制返回的 \`data.task_id\`，[查询任务](./video-task.md)直到状态为 \`succeeded\`，从 \`data.urls[0]\` 下载视频。

Fast 和 Mini 收到分辨率错误时，先改成 \`720p\`。要输出 \`1080p\`，请选 2.0 标准版。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~bash [cURL]
# 在 Bash 或 Zsh 中输入 video 分组的 Key
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl --silent --show-error --fail-with-body --max-time 60 \\
    https://ai.exrobottech.com/api/v1/video/generation \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}" \\
    -H 'Content-Type: application/json' \\
    -d '{
      "model": "volc05/seedance-2-0-tj",
      "content": [
        {"type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"}
      ],
      "duration": 5,
      "resolution": "720p",
      "ratio": "16:9",
      "generate_audio": false
    }'
)
~~~

~~~python [Python]
import json
from getpass import getpass
from urllib.request import Request, urlopen

key = getpass("EXAI API Key: ")
payload = {
    "model": "volc05/seedance-2-0-tj",
    "content": [{"type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"}],
    "duration": 5,
    "resolution": "720p",
    "ratio": "16:9",
    "generate_audio": False,
}
req = Request(
    "https://ai.exrobottech.com/api/v1/video/generation",
    data=json.dumps(payload).encode(),
    headers={
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
    },
)
with urlopen(req, timeout=60) as response:
    print(json.load(response)["data"]["task_id"])
~~~

:::

### 素材示例

使用参考素材时，将下方 JSON 中的 \`example.com\` 地址换成可访问的素材链接，再替换上方 cURL 的请求体。

::: code-group

~~~json [首帧]
{
  "model": "volc05/seedance-2-0-fast-tj",
  "content": [
    {
      "type": "text",
      "text": "镜头沿着林间小路缓缓前进。"
    },
    {
      "type": "image_url",
      "role": "first_frame",
      "image_url": {
        "url": "https://example.com/first_frame.jpg"
      }
    }
  ],
  "duration": 5,
  "resolution": "720p"
}
~~~

~~~json [首尾帧]
{
  "model": "volc05/seedance-2-0-tj",
  "content": [
    {
      "type": "text",
      "text": "固定镜头，让花苞逐渐绽放。"
    },
    {
      "type": "image_url",
      "role": "first_frame",
      "image_url": {
        "url": "https://example.com/first_frame.jpg"
      }
    },
    {
      "type": "image_url",
      "role": "last_frame",
      "image_url": {
        "url": "https://example.com/last_frame.jpg"
      }
    }
  ],
  "duration": 6,
  "resolution": "1080p"
}
~~~

:::

</aside>
</div>
`;export{n as default};
