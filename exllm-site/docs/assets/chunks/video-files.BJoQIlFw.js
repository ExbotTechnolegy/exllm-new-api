const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 获取与下载视频

<CopyApiMarkdown />
</div>

<EndpointAddress method="GET" path="/v1/tasks/{task_id}/artifacts" example="#request-example" />

[查询视频任务](./video-task.md)返回 \`succeeded\` 后，可以直接打开 \`data.urls[0]\`。在应用里保存视频时，也可以使用下面的 EXAI 文件接口。

<span id="列出视频文件"></span>

## Request {#请求参数}

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |

使用创建任务时的个人 Key。把 \`{task_id}\` 替换成[创建任务](./video.md)返回的 \`data.task_id\`。

## Responses {#成功响应}

| 字段 | 如何读取 |
| --- | --- |
| \`task_id\` | EXAI 任务 ID。 |
| \`artifacts\` | 文件列表。选择 \`key\` 为 \`video\` 的条目。 |
| \`content_url\` | 文件条目中的临时下载地址，请妥善保管。 |

## 下载视频 {#download}

<EndpointAddress method="GET" path="/v1/tasks/{task_id}/artifacts/video/content" />

响应体为视频文件。示例将它保存到新建的临时目录中。使用 Seedance 2.5 生成 MOV 时，把文件扩展名改为 \`.mov\`。

## 检查视频响应头 {#headers}

<EndpointAddress method="HEAD" path="/v1/tasks/{task_id}/artifacts/video/content" />

下载前可先查看响应状态和文件类型。文件大小以服务端实际返回的 \`Content-Length\` 为准，该字段可能缺省。

## 常见问题

- **404**　核对任务 ID、任务所属账号和文件名 \`video\`。
- **409**　文件尚未就绪。继续查询原任务，避免重复提交产生额外费用。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~bash [cURL]
# Bash 或 Zsh，先输入 Key 和任务 ID
printf 'EXAI API Key: '
IFS= read -r -s EXBOT_API_KEY
printf '\\nTask ID: '
IFS= read -r TASK_ID
BASE="https://ai.exrobottech.com/v1/tasks/\${TASK_ID}/artifacts"

# 列出文件
curl --fail-with-body -sS "$BASE" \\
  -H "Authorization: Bearer \${EXBOT_API_KEY}"

# 检查响应头
curl -sSI "$BASE/video/content" \\
  -H "Authorization: Bearer \${EXBOT_API_KEY}"

# 下载视频
OUT=$(mktemp -d) && curl -fsS "$BASE/video/content" \\
  -H "Authorization: Bearer \${EXBOT_API_KEY}" \\
  -o "$OUT/video.mp4" && printf '%s\\n' "$OUT/video.mp4"
unset EXBOT_API_KEY
~~~

~~~python [Python]
from getpass import getpass
from pathlib import Path
from tempfile import mkdtemp
from urllib.request import Request, urlopen
import json
import shutil

key = getpass("EXAI API Key: ")
task = input("Task ID: ").strip()
base = f"https://ai.exrobottech.com/v1/tasks/{task}/artifacts"
headers = {"Authorization": "Bearer " + key}
with urlopen(Request(base, headers=headers)) as response:
    print(json.load(response))
url = base + "/video/content"
with urlopen(Request(url, headers=headers, method="HEAD")) as response:
    print(response.headers.get("Content-Type"))
path = Path(mkdtemp()) / "video.mp4"
with urlopen(Request(url, headers=headers)) as response, path.open("wb") as out:
    shutil.copyfileobj(response, out)
print(path)
~~~

:::

</aside>
</div>
`;export{n as default};
