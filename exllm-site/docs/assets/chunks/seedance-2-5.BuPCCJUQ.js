const n=`<div class="api-reference-grid text-endpoint video-reference">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Seedance 2.5

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" example="#request-example" />

用参考图控制画面风格，或接着已有视频生成后续镜头。

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <视频分组的 Key>\` |
| \`Content-Type\` | \`application/json\` |

### 参数说明

**模型名称与渠道**

| 模型 | 渠道 | 模型名称 \`model\` |
| --- | --- | --- |
| Seedance 2.5 | volc05 | \`volc05/seedance-2-5-tj\` |

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>填写上表中的完整模型名称。</dd>
<dt>content <small>object[]</small><b>REQUIRED</b></dt>
<dd><p>输入给模型，生成视频的信息，支持文本、图片、音频、视频。支持以下几种组合：</p><ul><li>纯文本。</li><li>文本（可选）+ 图片（1-30 张）。</li><li>文本（可选）+ 视频（0-10 个）。</li><li>文本（可选）+ 音频（0-10 个）——可单独传入音频，无需搭配图片/视频。</li><li>文本（可选）+ 图片 + 音频。</li><li>文本（可选）+ 图片 + 视频。</li><li>文本（可选）+ 视频 + 音频。</li><li>文本（可选）+ 图片 + 视频 + 音频。</li></ul><p>参考图、参考视频、参考音频的数量上限按模型区分：Seedance 2.5 为 30 张 / 10 个 / 10 段。</p></dd>
<dt>duration <small>integer</small><b>REQUIRED</b></dt>
<dd>生成视频时长，单位：秒。volc05 渠道请显式传入 4~30 的整数秒。</dd>
</dl>
</details>

[上传本地素材](./video.md#media-upload)

<details open class="schema">
<summary>content[] · 素材类型与要求</summary>
<dl>
<dt>type <small>string</small><b>REQUIRED</b></dt>
<dd><code>text</code>、<code>image_url</code>、<code>video_url</code> 或 <code>audio_url</code>。</dd>
<dt>text <small>string</small></dt>
<dd><p>输入给模型的文本提示词，描述期望生成的视频。</p><ul><li><strong>提示词语言支持</strong>：中文、英文、日语、马来语、泰语、阿拉伯语、越南语、韩语、西班牙语、印度尼西亚语、葡萄牙语。</li><li><strong>提示词字数建议</strong>：中文提示词不超过 500 字，英文提示词不超过 1000 词。字数过多易导致信息分散，模型可能忽略细节、仅关注重点，进而造成视频缺失部分元素。</li></ul></dd>
<dt>role <small>string</small></dt>
<dd><p>图片/视频/音频的位置或用途。</p><p><strong>图片场景</strong></p><ul><li><strong>首帧</strong>：first_frame（或不填），需要传入 1 个 image_url 对象。</li><li><strong>首尾帧</strong>：first_frame 和 last_frame，需要传入 2 个 image_url 对象。传入的首尾帧图片可相同。首尾帧图片的宽高比不一致时，以首帧图片为主，尾帧图片会自动裁剪适配。</li><li><strong>参考图</strong>：reference_image，Seedance 2.5 可传入 1~30 个 image_url 对象，Seedance 2.5 flash 可传入 1~10 个。</li></ul><p><strong>视频场景</strong></p><ul><li>固定 reference_video。</li></ul><p><strong>音频场景</strong></p><ul><li>固定 reference_audio。</li></ul><p><strong>样片场景</strong></p><ul></ul></dd>
<dt>image_url.url <small>string</small></dt>
<dd><p>图片信息，可以是图片 URL / 图片 Base64 编码。</p><p><strong>传入单张图片要求</strong></p><ul><li><strong>格式</strong>：jpeg、png、webp、bmp、tiff、gif、heic、heif。</li><li><strong>宽高比（宽/高）</strong>：0.4~2.5。</li><li><strong>宽高长度（px）</strong>：300~6000。</li><li><strong>大小</strong>：单张图片小于 30 MB。请求体大小不超过 64 MB。大文件请勿使用 Base64 编码。</li></ul></dd>
<dt>video_url.url <small>string</small></dt>
<dd><p>视频信息，可以是视频 URL。</p><p><strong>传入单个视频要求</strong></p><ul><li><strong>视频格式</strong>：mp4、mov（H.264/H.265 视频编码，AAC/MP3 音频编码）。</li><li><strong>分辨率</strong>：480p、720p、1080p、4K。</li><li><strong>时长</strong>：非视频编辑任务 2~30 秒，视频编辑任务 4~30 秒；所有视频总时长不超过 30 秒。</li><li><strong>数量</strong>：Seedance 2.5 最多 10 个，Seedance 2.5 flash 最多 5 个。</li><li><strong>尺寸</strong>：宽高比 0.4~2.5；宽高长度 300~6000 px；总像素数 407696~8847360（即 614×664 至 4096×2160，宽和高的乘积需符合该区间要求）。</li><li><strong>大小</strong>：单个视频不超过 200 MB。</li><li><strong>帧率（FPS）</strong>：24~60。</li></ul></dd>
<dt>audio_url.url <small>string</small></dt>
<dd><p>音频信息，可以是音频 URL / Base64 编码。</p><p><strong>传入单个音频要求</strong></p><ul><li><strong>格式</strong>：wav、mp3。</li><li><strong>时长</strong>：单个音频时长 2~30 秒，所有音频总时长不超过 30 秒。</li><li><strong>数量</strong>：Seedance 2.5 最多 10 段，Seedance 2.5 flash 最多 5 段。</li><li><strong>大小</strong>：单个音频不超过 15 MB，请求体大小不超过 64 MB。大文件请勿使用 Base64 编码。</li></ul></dd>
</dl>
</details>

<details class="schema">
<summary>可选参数</summary>
<dl>
<dt>resolution <small>string</small></dt>
<dd>视频分辨率。默认 720p。支持 480p、720p、1080p、4k。</dd>
<dt>ratio <small>string</small></dt>
<dd><p>生成视频的宽高比例。可选值：16:9 / 4:3 / 1:1 / 3:4 / 9:16 / 21:9 / adaptive，默认值：adaptive。</p><p>adaptive：根据输入自动选择最合适的宽高比。图生视频，选择的宽高比和图片宽高比不一致时，会对输入图片进行裁剪，裁剪规则参考火山官网文档。</p><p>注意：Seedance 2.5 在视频编辑、视频延长、首帧 / 首尾帧生视频任务中存在特殊限制：</p><ul><li>仅支持配置 ratio 为 adaptive，不支持指定具体宽高比。</li><li>视频编辑 / 视频延长任务中，模型根据提示词意图选定待编辑视频或待延长视频，并自动保持输出视频宽高比和待编辑视频或待延长视频一致。</li><li>首帧 / 首尾帧生视频任务中，模型自动保持输出视频宽高比和 first_frame 指定的首帧图片一致。</li></ul></dd>
<dt>generate_audio <small>boolean</small></dt>
<dd><p>控制生成的视频是否包含与画面同步的声音。默认值：<code>true</code>。</p><p>注意：生成的有声视频均为双声道，与传入的音频声道数无关。</p><p>可选值：</p><ul><li><code>true</code>：模型输出的视频包含同步音频。模型会基于文本提示词与视觉内容，自动生成与之匹配的人声、音效及背景音乐。建议将对话部分置于双引号内，以优化音频生成效果。例如：男人叫住女人说："你记住，以后不可以用手指指月亮。"</li><li><code>false</code>：模型输出的视频为无声视频。</li></ul></dd>
<dt>watermark <small>boolean</small></dt>
<dd><p>生成视频是否包含水印。默认值：<code>false</code>。</p><p>可选值：</p><ul><li><code>false</code>：不含水印。</li><li><code>true</code>：含有水印，生成视频右下角会展示“AI 生成”水印。</li></ul></dd>
<dt>omni_reference_task_type <small>string</small></dt>
<dd>任务类型。auto（默认）、reference（参考生成）、extend（视频延长）。延长时需要参考视频，ratio 设为 adaptive。</dd>
<dt>output_format <small>string</small></dt>
<dd><p>输出视频的格式。默认值：<code>mp4</code>。</p><p>可选值：</p><ul><li><code>mp4</code>：通用格式，兼容性最好，采用标准色彩精度，可在网页、移动端、各类播放器及分发平台直接播放。</li><li><code>mov</code>：面向专业场景的高色彩精度格式，更好地保持画面色彩与亮度一致性、适用于调色、抠像、合成等对色彩还原要求高的专业后期加工。推荐在视频编辑、视频延长场景使用 mov 格式作为输入和输出。</li></ul><p>模型支持：Seedance 2.5 系列。</p></dd>
<dt>execution_expires_after <small>integer</small></dt>
<dd><p>任务超时阈值。指定任务提交后的过期时间（单位：秒），从 created_at 时间戳开始计算。默认值：172800 秒，即 48 小时。取值范围：3600~259200。</p><p>超过该时间后任务会被自动终止，并标记为 expired 状态。</p></dd>
<dt>safety_identifier <small>string</small></dt>
<dd><p>终端用户的唯一标识符，用于协助平台检测您的应用中可能违反火山方舟使用政策的用户。该标识符为英文字符串，需保证对单个用户固定且唯一，长度不超过 64 个字符。推荐传入对用户名、用户 ID 或邮箱进行哈希处理后生成的字符串，避免泄露用户隐私信息。</p></dd>
</dl>
</details>

### 参考生成与延长

参考生成时，\`reference_image\` 用于提供视觉参考。若要指定第一帧，请用 \`first_frame\` 并设 \`ratio: "adaptive"\`。

延长视频时，传入 \`reference_video\`，设置 \`omni_reference_task_type: "extend"\` 和 \`ratio: "adaptive"\`。提示词写清楚是向前还是向后延长。带参考视频的单价请在[模型广场](https://ai.exrobottech.com/pricing)查看。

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
2. cURL 和 Python 会提示输入 Key。其他示例从环境变量 \`EXBOT_API_KEY\` 读取 Key。
3. 复制返回的 \`data.task_id\`，[查询任务](./video-task.md)直到状态为 \`succeeded\`，从 \`data.urls[0]\` 下载视频。

当前 \`volc05\` 渠道不支持自动时长和视频编辑。省略时长可能会传入 \`-1\`，请直接填写秒数。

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
      "model": "volc05/seedance-2-5-tj",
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
    "model": "volc05/seedance-2-5-tj",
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

~~~js [JavaScript]
const body = JSON.stringify({
  "model": "volc05/seedance-2-5-tj",
    "duration": 5,
  "content": [
    {
      "type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"
    }
  ]
})
fetch("https://ai.exrobottech.com/api/v1/video/generation", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer " + process.env.EXBOT_API_KEY
  },
  body
})
~~~

~~~go [Go]
package main
import (
  "os"
  "fmt"
  "net/http"
  "io/ioutil"
  "strings"
)
func main() {
  url := "https://ai.exrobottech.com/api/v1/video/generation"
  body := strings.NewReader(\`{
    "model": "volc05/seedance-2-5-tj",
    "duration": 5,
    "content": [
      {
        "type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"
      }
    ]
  }\`)
  req, _ := http.NewRequest("POST", url, body)
  req.Header.Add("Authorization", "Bearer " + os.Getenv("EXBOT_API_KEY"))
  req.Header.Add("Content-Type", "application/json")
  res, _ := http.DefaultClient.Do(req)
  defer res.Body.Close()
  body, _ := ioutil.ReadAll(res.Body)
  fmt.Println(res)
  fmt.Println(string(body))
}
~~~

~~~java [Java]
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.net.http.HttpRequest.BodyPublishers;
var body = BodyPublishers.ofString("""{
  "model": "volc05/seedance-2-5-tj",
    "duration": 5,
  "content": [
    {
      "type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"
    }
  ]
}""");
HttpClient client = HttpClient.newBuilder()
  .connectTimeout(Duration.ofSeconds(10))
  .build();
HttpRequest.Builder requestBuilder = HttpRequest.newBuilder()
  .uri(URI.create("https://ai.exrobottech.com/api/v1/video/generation"))
  .header("Authorization", "Bearer " + System.getenv("EXBOT_API_KEY"))
  .header("Content-Type", "application/json")
  .POST(body)
  .build();
try {
  HttpResponse<String> response = client.send(requestBuilder.build(), BodyHandlers.ofString());
  System.out.println("Status code: " + response.statusCode());
  System.out.println("Response body: " + response.body());
} catch (Exception e) {
  e.printStackTrace();
}
~~~

~~~csharp [C#]
using System;
using System.Net.Http;
using System.Text;
var body = new StringContent("""
{
  "model": "volc05/seedance-2-5-tj",
    "duration": 5,
  "content": [
    {
      "type": "text", "text": "日出时，一叶小舟缓缓穿过湖面薄雾。"
    }
  ]
}
""", Encoding.UTF8, "application/json");
var client = new HttpClient();
client.DefaultRequestHeaders.Add("Authorization", "Bearer " + Environment.GetEnvironmentVariable("EXBOT_API_KEY"));
var response = await client.PostAsync("https://ai.exrobottech.com/api/v1/video/generation", body);
var responseBody = await response.Content.ReadAsStringAsync();
~~~

:::

### 素材示例

使用参考素材时，将下方 JSON 中的 \`example.com\` 地址换成可访问的素材链接，再替换上方 cURL 的请求体。

::: code-group

~~~json [参考图]
{
  "model": "volc05/seedance-2-5-tj",
  "content": [
    {
      "type": "text",
      "text": "参考图片的水彩风格，生成清晨的河岸。"
    },
    {
      "type": "image_url",
      "role": "reference_image",
      "image_url": {
        "url": "https://example.com/reference_image.jpg"
      }
    }
  ],
  "omni_reference_task_type": "reference",
  "duration": 8,
  "resolution": "720p"
}
~~~

~~~json [视频延长]
{
  "model": "volc05/seedance-2-5-tj",
  "content": [
    {
      "type": "text",
      "text": "向后延长镜头，小船驶出画面。"
    },
    {
      "type": "video_url",
      "role": "reference_video",
      "video_url": {
        "url": "https://example.com/reference_video.mp4"
      }
    }
  ],
  "omni_reference_task_type": "extend",
  "ratio": "adaptive",
  "duration": 5,
  "resolution": "720p"
}
~~~

:::

</aside>
</div>
`;export{n as default};
