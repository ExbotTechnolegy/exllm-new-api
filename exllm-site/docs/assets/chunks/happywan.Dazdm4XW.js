const e=`<div class="api-reference-grid text-endpoint video-reference">
<section class="api-reference-fields">
<div class="endpoint-heading">

# HappyWan 与 Prime

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" example="#request-example" />

示例使用 \`happywan-tj\`，使用 Prime 时将 \`model\` 改为 \`happywan-prime-tj\`。切换模型时修改 \`model\`，每次提交生成一条视频。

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
| HappyWan | 视频模型 | \`happywan-tj\` |
| HappyWan Prime | 视频模型 | \`happywan-prime-tj\` |

<details open class="schema">
<summary>BODY <b>REQUIRED</b></summary>
<dl>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>填写上表中的完整模型名称。</dd>
<dt>content <small>object[]</small><b>REQUIRED</b></dt>
<dd><p>提示词与素材数组，至少含一个 <code>text</code> 对象。一次只生成 1 条视频。</p><ul><li><strong>文本</strong>：提示词，最长 20000 字。</li><li><strong>图像</strong>：<code>image_url</code> 的 <code>role</code> 取 <code>first_frame</code> / <code>last_frame</code> / <code>reference_image</code>。</li><li><strong>视频</strong>：<code>video_url</code> 的 <code>role</code> 固定为 <code>reference_video</code>。</li><li><strong>音频</strong>：<code>audio_url</code> 的 <code>role</code> 固定为 <code>reference_audio</code>。</li></ul><p>素材数量上限：参考图 50 张、参考视频 10 段、参考音频 10 段。参考图单张不超过 30MB，边长 240~8000 像素；参考视频单段时长 2~45 秒，不超过 200MB；参考音频必须与参考图或参考视频一起使用，不允许只带音频。</p><p>首帧、首尾帧任务不能混入 <code>reference_image</code>、参考视频、参考音频。</p><p>提示词中用 <code>@图1</code>、<code>@视频1</code> 指代素材，编号按各自类型在 <code>content</code> 中的出现顺序从 1 起。</p></dd>
</dl>
</details>

[上传本地素材](./video.md#media-upload)

<details open class="schema">
<summary>content[] · 素材类型与要求</summary>
<dl>
<dt>type <small>string</small><b>REQUIRED</b></dt>
<dd><code>text</code>、<code>image_url</code>、<code>video_url</code> 或 <code>audio_url</code>。</dd>
<dt>text <small>string</small></dt>
<dd><p>提示词文本。<code>type</code> 为 <code>text</code> 时必填，最长 20000 字。</p></dd>
<dt>role <small>string</small></dt>
<dd><p>素材角色。<code>type</code> 为 <code>image_url</code>、<code>video_url</code>、<code>audio_url</code> 时必填，<code>text</code> 无需传。</p><p>可选值：</p><ul><li><code>first_frame</code>：首帧图像，最多 1 张。</li><li><code>last_frame</code>：尾帧图像，最多 1 张，必须与 <code>first_frame</code> 一起使用。</li><li><code>reference_image</code>：参考图像，最多 50 张。</li><li><code>reference_video</code>：参考视频，固定值，最多 10 段。</li><li><code>reference_audio</code>：参考音频，固定值，最多 10 段。</li></ul></dd>
<dt>image_url.url <small>string</small></dt>
<dd><p>图像素材地址。支持公网 HTTP/HTTPS URL，或 <code>data:{MIME};base64,{data}</code> 格式的 Base64 编码数据。</p><ul><li><strong>格式</strong>：单张不超过 30MB。</li><li><strong>分辨率</strong>：边长 240~8000 像素。</li></ul><p>示例值：<code>data:image/png;base64,iVBORw0KGgo...</code></p></dd>
<dt>video_url.url <small>string</small></dt>
<dd><p>视频素材地址。仅支持公网可访问的 mp4 / mov URL。</p><ul><li><strong>时长</strong>：单段 2~45 秒。</li><li><strong>大小</strong>：不超过 200MB。</li></ul></dd>
<dt>audio_url.url <small>string</small></dt>
<dd><p>音频素材地址。仅支持公网可访问的音频 URL，必须与参考图或参考视频一起使用。</p></dd>
</dl>
</details>

<details class="schema">
<summary>可选参数</summary>
<dl>
<dt>resolution <small>string</small></dt>
<dd><p>输出分辨率档位。可选值：<code>480p</code> / <code>720p</code> / <code>1080p</code>，默认值：720p。不支持 4k。</p></dd>
<dt>ratio <small>string</small></dt>
<dd><p>输出视频宽高比。</p><p>可选值：<code>21:9</code> / <code>16:9</code> / <code>4:3</code> / <code>1:1</code> / <code>3:4</code> / <code>9:16</code> / <code>adaptive</code>，默认值：16:9（带参考视频时跟随参考视频比例）。</p><p><code>adaptive</code> 仅在传入参考视频（<code>video_url</code>）时可用，不带参考视频传 <code>adaptive</code> 返回 400。</p></dd>
<dt>duration <small>integer</small></dt>
<dd><p>输出视频时长，单位为秒。取值范围：4~45，默认值：5。</p></dd>
<dt>omni_reference_task_type <small>string</small></dt>
<dd><p>视频生成任务类型。</p><p>可选值：</p><ul><li><code>auto</code>：模型根据输入素材自动判定任务类型（默认值）。</li><li><code>reference</code>：参考生视频。</li><li><code>edit</code>：视频编辑。</li><li><code>extend</code>：视频延长，必须带参考视频。</li></ul><p>首帧、首尾帧任务不能混入参考素材。</p></dd>
</dl>
</details>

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
2. cURL 和 Python 会提示输入 Key。其他示例从环境变量 \`EXBOT_API_KEY\` 读取 Key。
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

~~~js [JavaScript]
const body = JSON.stringify({
  "model": "happywan-tj",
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
    "model": "happywan-tj",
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
  "model": "happywan-tj",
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
  "model": "happywan-tj",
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
`;export{e as default};
