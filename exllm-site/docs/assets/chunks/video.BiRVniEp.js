const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 创建 Seedance 视频

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" example="#request-example" />

在[控制台](https://ai.exrobottech.com/keys)创建个人 Key 时选择「视频模型」分组（\`video\`）。四款特价版按生成视频的秒数收费。[查看模型报价](https://ai.exrobottech.com/pricing)。

提交文字或参考素材后，保存返回的 \`data.task_id\`，再用它[查询视频任务](./video-task.md)。生成期间请勿重复提交，每次创建都会产生一个新任务。

## 模型

按分辨率和是否传入参考视频选择每秒基础价。费用 = 基础价 × 视频分组倍率 × 实际生成秒数。传入参考视频时，按有参考视频的单价计算。选择自动时长时，先按该模型的最长时长预扣，完成后按返回的秒数结算。

| 版本 | model | 时长（秒） |
| --- | --- | --- |
| 2.0 | \`volc05/seedance-2-0-tj\` | 4–15 |
| 2.0 Fast | \`volc05/seedance-2-0-fast-tj\` | 4–15 |
| 2.0 Mini | \`volc05/seedance-2-0-mini-tj\` | 4–15 |
| 2.5 | \`volc05/seedance-2-5-tj\` | 4–30 |

## 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <EXAI 个人 Key>\` |
| \`Content-Type\` | \`application/json\` |

## 请求体

| 参数 | 说明 |
| --- | --- |
| \`model\` | 必填。填写上表的完整模型 ID。 |
| \`content\` | 必填。非空数组，每项代表一段文字或一份素材。 |
| \`duration\` | 整数秒。\`-1\` 由模型决定时长。2.0 系列默认 5，2.5 默认 -1。首次测试建议明确填 5。 |
| \`resolution\` | 默认 \`720p\`。均支持 \`480p\` 和 \`720p\`，2.0 标准版和 2.5 还支持 \`1080p\`、\`4k\`。 |
| \`ratio\` | 默认 \`adaptive\`，可选 \`16:9\`、\`4:3\`、\`1:1\`、\`3:4\`、\`9:16\`、\`21:9\`。 |
| \`generate_audio\` | 是否同步生成声音，默认 \`true\`。 |
| \`watermark\` | 是否添加水印，默认 \`false\`。 |
| \`execution_expires_after\` | 任务超时秒数，范围 3600–259200。 |
| \`safety_identifier\` | 可选，最长 64 个字符。使用稳定、匿名的用户标识。 |

## 参考素材

纯文字使用 \`{"type":"text","text":"镜头缓慢向前移动"}\`。为视频指定首帧时，在同一个 \`content\` 数组中增加下列对象，将示例地址换为上游可访问的图片链接。

~~~json
{
  "type": "image_url",
  "role": "first_frame",
  "image_url": { "url": "https://example.com/start.jpg" }
}
~~~

| 素材类型 | role | 2.0 系列 / 2.5 上限 |
| --- | --- | --- |
| \`image_url\` | \`first_frame\`、\`last_frame\` 或 \`reference_image\` | 参考图 9 / 30 张 |
| \`video_url\` | \`reference_video\` | 3 / 10 段，合计 15 / 30 秒 |
| \`audio_url\` | \`reference_audio\` | 3 / 10 段 |

视频、音频的地址分别填写在 \`video_url.url\`、\`audio_url.url\`。2.0 系列传音频时还需提供图片或视频。

## 2.5 专用参数

\`output_format\` 可选 \`mp4\` 或 \`mov\`。使用首帧或首尾帧时，保持 \`ratio\` 为 \`adaptive\`。

\`omni_reference_task_type\` 默认 \`auto\`。可指定 \`reference\`（参考生成）、\`edit\`（编辑）或 \`extend\`（延长）。编辑和延长都需要参考视频及 \`adaptive\` 比例，编辑还要设置 \`duration: -1\`。

当前使用轮询获取结果。请省略回调、样片、原始响应和工具调用参数。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

## 提交一个 5 秒视频任务

::: code-group

~~~bash [cURL]
# 在 Bash 或 Zsh 中输入 EXAI 个人 Key
printf 'EXAI API Key: '
IFS= read -r -s EXBOT_API_KEY
printf '\\n'
export EXBOT_API_KEY

curl -sS --fail-with-body \\
  https://ai.exrobottech.com/api/v1/video/generation \\
  -H "Authorization: Bearer $EXBOT_API_KEY" \\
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
~~~

~~~python [Python]
import os
import requests

response = requests.post(
    "https://ai.exrobottech.com/api/v1/video/generation",
    headers={"Authorization": "Bearer " + os.environ["EXBOT_API_KEY"]},
    json={
        "model": "volc05/seedance-2-0-tj",
        "content": [{"type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"}],
        "duration": 5,
        "resolution": "720p",
        "ratio": "16:9",
        "generate_audio": False,
    },
    timeout=60,
)
response.raise_for_status()
print(response.json()["data"]["task_id"])
~~~

:::

## 已受理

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

接下来，复制 \`task_id\` 到[查询示例](./video-task.md#request-example)。等待生成时 \`urls\` 为空。

</aside>
</div>
`;export{n as default};
