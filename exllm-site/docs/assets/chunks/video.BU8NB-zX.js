const n=`<div class="api-reference-grid text-endpoint video-reference">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 创建视频任务

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" example="#request-example" />

使用 Seedance 或 HappyWan 提交文字或参考素材，生成一个视频任务。保存返回的 \`data.task_id\`，用它[查询视频任务](./video-task.md)。

模型示例　[Seedance 2.0](./seedance-2.md) · [Seedance 2.5](./seedance-2-5.md) · [HappyWan 与 Prime](./happywan.md)

### 上传素材 {#media-upload}

| 素材 | 请求方式 |
| --- | --- |
| 本地图片 | <a href="#photo-example" target="_self">把图片和提示词一起提交</a> |
| 本地视频、音频或混合素材 | <a href="#upload-example" target="_self">先上传素材，再用返回的链接创建任务</a> |
| 已有图片链接或生图结果 | <a href="#link-example" target="_self">直接使用图片链接</a> |

素材示例使用环境变量 \`EXBOT_API_KEY\` 读取「视频模型」分组的 Key。Python 上传示例需要 \`requests\`。

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span>

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>完整模型 ID。示例使用 <code>volc05/seedance-2-0-tj</code>，对应「视频模型」分组（<code>video</code>）。</dd>
<dt>content <small>object[]</small><b>REQUIRED</b></dt>
<dd>非空数组。每项是一段文字或一份图片、视频、音频素材。</dd>
</dl>
</details>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |
| \`Content-Type\` | \`application/json\` |

在[控制台](https://ai.exrobottech.com/keys)创建个人 Key 时选择「视频模型」分组。

图片直传和素材上传使用 \`multipart/form-data\`，由客户端自动设置请求头及文件边界。图片直传使用 \`image\` 或 \`first_frame\` 指定首帧，可选 \`last_frame\`。多图参考请重复传 \`reference_image\`，不能和首尾帧混用。

### 模型 {#模型}

| 版本 | 模型 ID | 时长（秒） |
| --- | --- | --- |
| Seedance 2.0 | \`volc05/seedance-2-0-tj\` | 4–15 |
| Seedance 2.0 Fast | \`volc05/seedance-2-0-fast-tj\` | 4–15 |
| Seedance 2.0 Mini | \`volc05/seedance-2-0-mini-tj\` | 4–15 |
| Seedance 2.5 | \`volc05/seedance-2-5-tj\` | 4–30 |
| HappyWan | \`happywan-tj\` | 4–45 |
| HappyWan Prime | \`happywan-prime-tj\` | 4–45 |

### HappyWan 参数

两款 HappyWan 都要求 \`content\` 至少包含一项 \`text\`，提示词最长 20,000 字。以下参数可选。

| 参数 | 类型 | 使用场景 |
| --- | --- | --- |
| \`duration\` | integer | 4–45 秒，默认 \`5\`。 |
| \`resolution\` | string | \`480p\`、\`720p\` 或 \`1080p\`，默认 \`720p\`。 |
| \`ratio\` | string | 默认 \`16:9\`，还支持 \`21:9\`、\`4:3\`、\`1:1\`、\`3:4\`、\`9:16\`。传入参考视频时可用 \`adaptive\`。 |
| \`omni_reference_task_type\` | string | \`auto\`（默认）、\`reference\`、\`edit\` 或 \`extend\`。延长视频时须提供参考视频。 |

参考素材的 \`role\` 必填，格式见[参考素材](#参考素材)。最多支持 50 张参考图、10 段参考视频和 10 段参考音频。音频需搭配参考图或参考视频。首帧可以单独使用，尾帧需搭配首帧，两者均不能与其他参考素材混用。

创建 HappyWan Prime 任务时，在右侧示例中使用以下请求体。使用 HappyWan 时将 \`model\` 改为 \`happywan-tj\`。

~~~json
{
  "model": "happywan-prime-tj",
  "content": [{"type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"}],
  "duration": 5,
  "resolution": "720p"
}
~~~

### Seedance 参数 {#请求体}

| 参数 | 类型 | 使用场景 |
| --- | --- | --- |
| \`duration\` | integer | 请显式填写整数秒数。2.0 系列为 4–15，2.5 为 4–30。当前 \`volc05\` 渠道不支持 \`-1\`。 |
| \`resolution\` | string | 默认 \`720p\`。均支持 \`480p\` 和 \`720p\`。2.0 和 2.5 另支持 \`1080p\`、\`4k\`。 |
| \`ratio\` | string | 默认 \`adaptive\`，可选 \`16:9\`、\`4:3\`、\`1:1\`、\`3:4\`、\`9:16\`、\`21:9\`。 |
| \`generate_audio\` | boolean | 同步生成声音，默认 \`true\`。 |
| \`watermark\` | boolean | 添加水印，默认 \`false\`。 |
| \`execution_expires_after\` | integer | 任务超时时间，范围 3600–259200 秒。 |
| \`safety_identifier\` | string | 稳定、匿名的用户标识，最长 64 个字符。 |

### 参考素材

纯文字使用 \`{"type":"text","text":"镜头缓慢向前移动"}\`。为视频指定首帧时，在同一个 \`content\` 数组中增加下列对象，将示例地址换为上游可访问的图片链接。

~~~json
{
  "type": "image_url",
  "role": "first_frame",
  "image_url": { "url": "https://example.com/start.jpg" }
}
~~~

| 素材类型 | role | Seedance 2.0 系列 / 2.5 上限 |
| --- | --- | --- |
| \`image_url\` | \`first_frame\`、\`last_frame\` 或 \`reference_image\` | 参考图 9 / 30 张 |
| \`video_url\` | \`reference_video\` | 3 / 10 段，合计 15 / 30 秒 |
| \`audio_url\` | \`reference_audio\` | 3 / 10 段 |

视频、音频的地址分别填写在 \`video_url.url\`、\`audio_url.url\`。2.0 系列传音频时还需提供图片或视频。

### Seedance 2.5 专用参数

\`output_format\` 可选 \`mp4\` 或 \`mov\`。使用首帧或首尾帧时，保持 \`ratio\` 为 \`adaptive\`。

\`omni_reference_task_type\` 默认 \`auto\`。可指定 \`reference\`（参考生成）或 \`extend\`（延长）。延长需要参考视频及 \`adaptive\` 比例。当前 \`volc05\` 渠道不支持视频编辑（\`edit\`）。

当前使用轮询获取结果。请省略回调、样片、原始响应和工具调用参数。

## Responses {#成功响应}

| 字段 | 如何读取 |
| --- | --- |
| \`data.task_id\` | 任务 ID，填入[查询接口](./video-task.md#request-example)的路径。 |
| \`data.task_status\` | 初始状态通常为 \`queued\`，表示已排队。 |
| \`data.urls\` | 完成前为空数组。等待期间请查询原任务，重复提交会创建新任务。 |

### 返回示例 · HTTP 200 {#已受理}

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

### 计费说明

视频特价版按生成视频的秒数收费。在[模型广场](https://ai.exrobottech.com/pricing)选择「视频模型」分组，按分辨率查看单价。Seedance 还区分是否传入参考视频。分组单价已包含倍率，乘以实际生成秒数即可计算费用。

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

### 用一张照片做开场 {#photo-example}

把照片放到当前目录，将 \`photo.png\` 换成文件名。图片直接随创建请求发送，一次就能拿到任务号。

::: code-group

~~~bash [cURL]
curl --fail-with-body -sS \\
  https://ai.exrobottech.com/api/v1/video/generation \\
  -H "Authorization: Bearer $EXBOT_API_KEY" \\
  -F "model=volc05/seedance-2-0-tj" \\
  -F "prompt=镜头缓慢推进，湖面泛起涟漪" \\
  -F "duration=5" \\
  -F "image=@photo.png"
~~~

~~~python [Python]
import os
import requests

headers = {
    "Authorization": "Bearer " + os.environ["EXBOT_API_KEY"]
}
with open("photo.png", "rb") as photo:
    response = requests.post(
        "https://ai.exrobottech.com/api/v1/video/generation",
        headers=headers,
        data={
            "model": "volc05/seedance-2-0-tj",
            "prompt": "镜头缓慢推进，湖面泛起涟漪",
            "duration": 5,
        },
        files={"image": photo},
        timeout=90,
    )
response.raise_for_status()
print(response.json()["data"]["task_id"])
~~~

:::

单张图片小于 30 MB。一次直传最多 32 个文件，还要符合[模型张数限制](#参考素材)和请求体大小限制。HappyWan 系列会为直传的图片生成 1 小时有效的临时链接，供模型读取。

### 上传视频或音频 {#upload-example}

**第一步　上传文件，拿到链接**

以本地视频 \`clip.mp4\` 为例。每次上传一份素材，有多份就逐个上传。

::: code-group

~~~bash [cURL]
curl --fail-with-body -sS \\
  https://ai.exrobottech.com/v1/files \\
  -H "Authorization: Bearer $EXBOT_API_KEY" \\
  -F "file=@clip.mp4"
~~~

~~~python [Python]
import os
import requests

headers = {
    "Authorization": "Bearer " + os.environ["EXBOT_API_KEY"]
}
with open("clip.mp4", "rb") as clip:
    response = requests.post(
        "https://ai.exrobottech.com/v1/files",
        headers=headers,
        files={"file": clip},
        timeout=120,
    )
response.raise_for_status()
print(response.json()["url"])
~~~

:::

上传返回示例

~~~json
{
  "url": "https://ai.exrobottech.com/v1/temporary-media/example",
  "mime_type": "video/mp4",
  "bytes": 284516,
  "expires_at": 1800000000
}
~~~

**复制返回的 \`url\`。** 它指向你刚上传的素材。临时链接有效期为 1 小时，拿到链接的人都能读取。过期后请重新上传。

**第二步　用链接创建视频任务**

将下面的 \`VIDEO_URL\` 替换成刚复制的完整网址。提交后保存 \`data.task_id\`。

::: code-group

~~~bash [cURL]
curl --fail-with-body -sS \\
  https://ai.exrobottech.com/api/v1/video/generation \\
  -H "Authorization: Bearer $EXBOT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
  "model": "volc05/seedance-2-0-tj",
  "duration": 5,
  "content": [
    {
      "type": "text",
      "text": "参考这段视频的运镜，让小船逐渐驶近。"
    },
    {
      "type": "video_url",
      "role": "reference_video",
      "video_url": {
        "url": "VIDEO_URL"
      }
    }
  ]
}'
~~~

~~~python [Python]
import os
import requests

headers = {
    "Authorization": "Bearer " + os.environ["EXBOT_API_KEY"]
}
payload = {
  "model": "volc05/seedance-2-0-tj",
  "duration": 5,
  "content": [
    {
      "type": "text",
      "text": "参考这段视频的运镜，让小船逐渐驶近。"
    },
    {
      "type": "video_url",
      "role": "reference_video",
      "video_url": {
        "url": "VIDEO_URL"
      }
    }
  ]
}
response = requests.post(
    "https://ai.exrobottech.com/api/v1/video/generation",
    headers=headers, json=payload, timeout=90
)
response.raise_for_status()
print(response.json()["data"]["task_id"])
~~~

:::

**换成音频或混合素材时**，每份素材在 \`content\` 里各占一项。Seedance 2.0 和 HappyWan 系列使用音频时，还需要参考图或参考视频。

| 上传的文件 | 链接填到 | 参考角色 \`role\` |
| --- | --- | --- |
| 图片 | \`image_url.url\` | \`reference_image\` |
| 视频 | \`video_url.url\` | \`reference_video\` |
| 音频 | \`audio_url.url\` | \`reference_audio\` |

<a href="/docs/api/视频接口.md" download>下载混合素材的完整 Python 接入指南</a>

默认每个文件最大 64 MB，图片须小于 30 MB。\`mime_type\` 表示文件类型，\`bytes\` 表示字节数，\`expires_at\` 是过期时间（Unix 秒）。

### 用已有图片链接做开场 {#link-example}

已有模型可访问的图片网址时，直接把它填到下面的 \`IMAGE_URL\`。

如果图片由 EXAI 生成，**在非流式生图请求中**加上 \`X-Temporary-Image-URL: 1\`，用生图分组的 Key 获取图片。

- **GPT 图片**　复制 \`data[0].url\`。
- **Gemini 图片**　在 \`candidates[].content.parts[]\` 中找到图片，复制该项的 \`temporary_url\`。

换回**视频分组**的 Key，运行下面的示例。EXAI 临时链接有效期为 1 小时，已有的上游链接以提供方的有效期为准。若只返回了图片数据，先保存为图片，再用<a href="#photo-example" target="_self">本地照片直传</a>。

::: code-group

~~~bash [cURL]
curl --fail-with-body -sS \\
  https://ai.exrobottech.com/api/v1/video/generation \\
  -H "Authorization: Bearer $EXBOT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
  "model": "volc05/seedance-2-0-tj",
  "duration": 5,
  "content": [
    {
      "type": "text",
      "text": "让画面中的小船缓缓驶入远处的雾里。"
    },
    {
      "type": "image_url",
      "role": "first_frame",
      "image_url": {
        "url": "IMAGE_URL"
      }
    }
  ]
}'
~~~

~~~python [Python]
import os
import requests

headers = {
    "Authorization": "Bearer " + os.environ["EXBOT_API_KEY"]
}
payload = {
  "model": "volc05/seedance-2-0-tj",
  "duration": 5,
  "content": [
    {
      "type": "text",
      "text": "让画面中的小船缓缓驶入远处的雾里。"
    },
    {
      "type": "image_url",
      "role": "first_frame",
      "image_url": {
        "url": "IMAGE_URL"
      }
    }
  ]
}
response = requests.post(
    "https://ai.exrobottech.com/api/v1/video/generation",
    headers=headers, json=payload, timeout=90
)
response.raise_for_status()
print(response.json()["data"]["task_id"])
~~~

:::

[拿到任务号后，查看进度与下载方式](./video-task.md#request-example)

</aside>
</div>
`;export{n as default};
