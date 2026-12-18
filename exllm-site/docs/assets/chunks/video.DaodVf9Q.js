const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 创建视频任务

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" />
<strong id="media-upload">上传图片、视频、音频</strong>　每次上传一份素材，使用视频分组的 Key。<br><code style="white-space:pre-wrap;overflow-wrap:anywhere">curl https://ai.exrobottech.com/v1/files -H "Authorization: Bearer $API_KEY" -F "file=@clip.mp4"</code><br>响应包含 <code>url</code>、<code>mime_type</code>、<code>bytes</code> 和 <code>expires_at</code>（Unix 秒）。链接有效期 1 小时，持有者可读取。默认单文件上限 64 MB，图片小于 30 MB。按模型限制分别上传后，把地址填到 JSON 的 <code>image_url.url</code>、<code>video_url.url</code> 或 <code>audio_url.url</code>。<a href="/docs/api/视频接口.md">下载完整接入示例（Python）</a>。<br><br><strong>本地图片直传</strong>　使用 <code>multipart/form-data</code>，由 cURL 自动设置请求头。<br><code style="white-space:pre-wrap;overflow-wrap:anywhere">curl https://ai.exrobottech.com/api/v1/video/generation -H "Authorization: Bearer $API_KEY" -F "model=volc05/seedance-2-0-tj" -F "prompt=镜头缓慢推进" -F "image=@photo.png"</code><br><code>image</code> 或 <code>first_frame</code> 指定首帧，可再传 <code>last_frame</code>。多图参考时改为重复传 <code>reference_image</code>，与首尾帧互斥。单图小于 30 MB，每次最多 32 个文件，同时受模型张数和请求体大小限制。HappyWan 和 Prime 必须提供提示词，平台为上传图片生成有效期 1 小时的临时链接供上游读取。<br><strong>复用生图结果</strong>　非流式生图加请求头 <code>X-Temporary-Image-URL: 1</code>，将 GPT 图片的 <code>data[0].url</code> 或 Gemini 图片部分的 <code>temporary_url</code> 填入下方 JSON 的 <code>content[].image_url.url</code>。持有临时链接即可读取图片。


使用 Seedance 或 HappyWan 提交文字或参考素材，生成一个视频任务。保存返回的 \`data.task_id\`，用它[查询视频任务](./video-task.md)。

模型示例　[Seedance 2.0](./seedance-2.md) · [Seedance 2.5](./seedance-2-5.md) · [HappyWan 与 Prime](./happywan.md)

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看调用示例 ↓</a>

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

</aside>
</div>
`;export{n as default};
