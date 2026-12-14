const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 查询视频任务

<CopyApiMarkdown />
</div>

<EndpointAddress method="GET" path="/api/v1/task/{task_id}" example="#request-example" />

使用提交任务时的「视频模型」分组个人 Key 查询进度和结果。以下响应为示例。

把路径里的 \`{task_id}\` 换成[创建视频](./video.md)时收到的 \`data.task_id\`。使用同一账户的 EXAI 个人 Key，发送请求头 \`Authorization: Bearer <个人 Key>\`。无需请求体。

## 判断是否完成

请求成功后读取 \`data.task_status\`。示例中 \`code: 200\` 表示查询成功，生成结果由任务状态决定。

| task_status | 下一步 |
| --- | --- |
| \`queued\` | 排队中，稍后查询同一个 ID。 |
| \`running\` | 生成中，建议每 10 秒查询一次。 |
| \`succeeded\` | 读取 \`data.urls[0]\`，及时下载视频。 |
| \`failed\` | 停止轮询，核对参数和素材。联系支持时附上任务 ID。 |

## 下载和用量

\`data.urls\` 是临时下载链接数组。直接访问返回的链接即可，请妥善保管。生成完成前数组为空。

\`data.usage\` 显示上游返回的用量，可能包含视频秒数 \`seconds\`、输入 \`input_tokens\`、输出 \`output_tokens\` 和总量 \`total_tokens\`。实际扣费请查看[使用日志](https://ai.exrobottech.com/usage-logs/common)。

## 查询失败

- **401**　检查个人 Key 和请求头中的 \`Bearer\`。
- **404**　检查任务 ID 和登录账户，注意区分 \`task_id\` 与 \`request_id\`。
- **429**　延长查询间隔。保留已有任务 ID，继续查询原任务。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

## 查询一次

在创建任务的终端中运行，替换 \`task_example\`。

::: code-group

~~~bash [cURL]
TASK_ID='task_example'
curl -sS --fail-with-body \\
  "https://ai.exrobottech.com/api/v1/task/$TASK_ID" \\
  -H "Authorization: Bearer $EXBOT_API_KEY"
~~~

~~~python [Python]
import os
import requests

task_id = "task_example"
response = requests.get(
    f"https://ai.exrobottech.com/api/v1/task/{task_id}",
    headers={"Authorization": "Bearer " + os.environ["EXBOT_API_KEY"]},
    timeout=30,
)
response.raise_for_status()
task = response.json()["data"]
print(task["task_status"])
if task["task_status"] == "succeeded" and task["urls"]:
    print(task["urls"][0])
~~~

:::

## 完成响应示例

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

</aside>
</div>
`;export{n as default};
