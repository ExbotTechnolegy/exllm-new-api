const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# HappyWan 与 Prime

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" example="#request-example" />
<strong>本地图片直传</strong>　使用 <code>multipart/form-data</code>，由 cURL 自动设置请求头。<br><code style="white-space:pre-wrap;overflow-wrap:anywhere">curl https://ai.exrobottech.com/api/v1/video/generation -H "Authorization: Bearer $API_KEY" -F "model=happywan-tj" -F "prompt=镜头缓慢推进" -F "image=@photo.png"</code><br><code>image</code> 或 <code>first_frame</code> 指定首帧，可再传 <code>last_frame</code>。多图参考时改为重复传 <code>reference_image</code>，与首尾帧互斥。单图小于 30 MB，每次最多 32 个文件，同时受模型张数和请求体大小限制。HappyWan 和 Prime 必须提供提示词，平台为上传图片生成有效期 1 小时的临时链接供上游读取。<br><strong>复用生图结果</strong>　非流式生图加请求头 <code>X-Temporary-Image-URL: 1</code>，将 GPT 图片的 <code>data[0].url</code> 或 Gemini 图片部分的 <code>temporary_url</code> 填入下方 JSON 的 <code>content[].image_url.url</code>。持有临时链接即可读取图片。


示例使用 \`happywan-tj\`，使用 Prime 时将 \`model\` 改为 \`happywan-prime-tj\`。切换模型时修改 \`model\`，每次提交生成一条视频。

## Request {#请求参数}

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>选择下方模型 ID。</dd>
<dt>content <small>object[]</small><b>REQUIRED</b></dt>
<dd>传入文本描述及可选的素材。</dd>
</dl>
</details>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |
| \`Content-Type\` | \`application/json\` |

### 参数说明

| 参数 | 填写内容 |
| --- | --- |
| \`model\` | \`happywan-tj\` 或 \`happywan-prime-tj\` |
| \`duration\` | 4–45 秒，默认 5 秒 |
| \`resolution\` | \`480p\`、\`720p\`、\`1080p\`，默认 \`720p\` |

### 文字与多素材参考

\`content\` 至少包含一项 \`text\`。参考图用 \`reference_image\`，音频用 \`reference_audio\`，视频用 \`reference_video\`。最多 50 张图、10 段视频和 10 段音频。

单张参考图不超过 30 MB，边长 240–8000 像素。参考视频每段 2–45 秒，不超过 200 MB。音频需要搭配参考图或参考视频。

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

首帧、首尾帧与参考素材不能混用。只有传入参考视频时才能使用 \`adaptive\`。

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
      "model": "happywan-tj",
      "content": [
        {"type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"}
      ],
      "duration": 5,
      "resolution": "720p",
      "ratio": "16:9"
    }'
)
~~~

~~~python [Python]
import json
from getpass import getpass
from urllib.request import Request, urlopen

key = getpass("EXAI API Key: ")
payload = {
    "model": "happywan-tj",
    "content": [{"type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"}],
    "duration": 5,
    "resolution": "720p",
    "ratio": "16:9",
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

~~~json [文字生成]
{
  "model": "happywan-tj",
  "content": [
    {
      "type": "text",
      "text": "一只白鹭从浅滩起飞，镜头跟随它掠过水面。"
    }
  ],
  "duration": 5,
  "resolution": "720p",
  "ratio": "16:9"
}
~~~

~~~json [图片与音频]
{
  "model": "happywan-prime-tj",
  "content": [
    {
      "type": "text",
      "text": "按照音乐节奏，让图中的纸船在水面轻轻起伏。"
    },
    {
      "type": "image_url",
      "role": "reference_image",
      "image_url": {
        "url": "https://example.com/reference_image.jpg"
      }
    },
    {
      "type": "audio_url",
      "role": "reference_audio",
      "audio_url": {
        "url": "https://example.com/reference_audio.mp3"
      }
    }
  ],
  "omni_reference_task_type": "reference",
  "duration": 6,
  "resolution": "720p"
}
~~~

:::

</aside>
</div>
`;export{n as default};
