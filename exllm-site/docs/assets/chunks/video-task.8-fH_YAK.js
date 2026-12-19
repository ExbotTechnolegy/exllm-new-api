const n=`<div class="api-reference-grid text-endpoint video-reference">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 查询视频任务

<CopyApiMarkdown />
</div>

<EndpointAddress method="GET" path="/api/v1/task/{task_id}" example="#request-example" />

使用[创建视频](./video.md)返回的 \`data.task_id\` 查询进度。任务完成后，从 \`data.urls[0]\` 读取视频下载链接。

## Request {#请求参数}

<span class="mime-type">PATH PARAMETERS</span>

<details open class="schema">
<summary>PATH <b>REQUIRED</b></summary>
<dl>
<dt>task_id <small>string</small><b>REQUIRED</b></dt>
<dd>将路径里的 <code>{task_id}</code> 替换为创建视频时收到的任务 ID。请区分 <code>task_id</code> 和 <code>request_id</code>。</dd>
</dl>
</details>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |

使用提交任务时的「视频模型」分组个人 Key。GET 请求无需请求体。

其他语言示例从环境变量 \`EXBOT_API_KEY\` 和 \`TASK_ID\` 读取视频 Key 与任务 ID。

## Responses {#成功响应}

| 字段 | 如何读取 |
| --- | --- |
| \`code\` | \`200\` 表示查询成功，生成进度见 \`data.task_status\`。 |
| \`data.task_status\` | 任务状态，见下表。 |
| \`data.urls\` | 完成前为空数组。完成后请及时下载并妥善保管临时链接。 |
| \`data.usage.seconds\` | 实际生成秒数，用于特价版结算。Token 数仅供查看。 |
| \`data.task_id\` | 当前任务 ID。 |
| \`data.expired\` | 返回的有效期信息。 |
| \`message\` | 状态说明。 |
| \`request_id\` | 本次请求的标识。 |

### 任务状态 {#判断是否完成}

| task_status | 下一步 |
| --- | --- |
| \`queued\` | 排队中，稍后查询同一个 ID。 |
| \`running\` | 生成中，建议每 10 秒查询一次。 |
| \`succeeded\` | 读取 \`data.urls[0]\`，及时[下载视频](./video-files.md)。 |
| \`failed\` | 停止轮询，核对参数和素材。联系支持时附上任务 ID。 |

### 返回示例 · HTTP 200 {#完成响应示例}

~~~json
{
  "code": 200,
  "message": "success",
  "request_id": "req_example",
  "data": {
    "task_id": "task_example",
    "task_status": "succeeded",
    "urls": ["https://example.com/video.mp4"],
    "usage": { "seconds": 5, "output_tokens": 108000 },
    "expired": ""
  }
}
~~~

可在[使用日志](https://ai.exrobottech.com/usage-logs/common)核对费用。

### 查看任务进度 {#progress}

<EndpointAddress method="GET" path="/v1/tasks/{task_id}" />

需要查看进度或失败原因时，使用 EXAI 通用任务接口。沿用同一把 Key 和任务 ID，将查询示例中的路径换成 \`/v1/tasks/{task_id}\`。该接口直接返回以下顶层字段。

| 字段 | 用途 |
| --- | --- |
| \`status\` | \`SUCCESS\` 表示成功，\`FAILURE\` 表示失败。 |
| \`progress\` | 任务进度，具体数值取决于上游回报。 |
| \`fail_reason\` | 任务失败时查看原因。 |

成功后可用同一任务 ID [列出视频文件](./video-files.md)。如果只需要临时下载链接，直接使用本页顶部的查询接口即可。

### 查询失败

- **401**　检查个人 Key 和请求头中的 \`Bearer\`。
- **404**　检查任务 ID 和登录账户，注意区分 \`task_id\` 与 \`request_id\`。
- **429**　延长查询间隔。保留已有任务 ID，继续查询原任务。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~bash [cURL]
# 在 Bash 或 Zsh 中输入 video 分组的 Key 和任务 ID
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\nTask ID: '
  IFS= read -r TASK_ID || exit 1
  curl --silent --show-error --fail-with-body --max-time 30 \\
    "https://ai.exrobottech.com/api/v1/task/\${TASK_ID}" \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}"
)
~~~

~~~python [Python]
import json
from getpass import getpass
from urllib.request import Request, urlopen

key = getpass("EXAI API Key: ")
task_id = input("Task ID: ").strip()
req = Request(
    f"https://ai.exrobottech.com/api/v1/task/{task_id}",
    headers={"Authorization": "Bearer " + key},
)
with urlopen(req, timeout=30) as response:
    task = json.load(response)["data"]
    print(task["task_status"])
    if task["task_status"] == "succeeded" and task["urls"]:
        print(task["urls"][0])
~~~

~~~js [JavaScript]
fetch("https://ai.exrobottech.com/api/v1/task/" + process.env.TASK_ID, {
  method: "GET",
  headers: {
    "Authorization": "Bearer " + process.env.EXBOT_API_KEY
  }
})
~~~

~~~go [Go]
package main
import (
  "os"
  "fmt"
  "net/http"
  "io/ioutil"
)
func main() {
  url := "https://ai.exrobottech.com/api/v1/task/" + os.Getenv("TASK_ID")
  req, _ := http.NewRequest("GET", url, nil)
  req.Header.Add("Authorization", "Bearer " + os.Getenv("EXBOT_API_KEY"))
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
HttpClient client = HttpClient.newBuilder()
  .connectTimeout(Duration.ofSeconds(10))
  .build();
HttpRequest.Builder requestBuilder = HttpRequest.newBuilder()
  .uri(URI.create("https://ai.exrobottech.com/api/v1/task/" + System.getenv("TASK_ID")))
  .header("Authorization", "Bearer " + System.getenv("EXBOT_API_KEY"))
  .GET()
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
var client = new HttpClient();
client.DefaultRequestHeaders.Add("Authorization", "Bearer " + Environment.GetEnvironmentVariable("EXBOT_API_KEY"));
var response = await client.GetAsync("https://ai.exrobottech.com/api/v1/task/" + Environment.GetEnvironmentVariable("TASK_ID"));
var responseBody = await response.Content.ReadAsStringAsync();
~~~

:::

</aside>
</div>
`;export{n as default};
