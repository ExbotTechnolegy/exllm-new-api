const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# OpenAI 模型列表

<CopyApiMarkdown />
</div>

<EndpointAddress method="GET" path="/v1/models" example="#request-example" />

查询当前个人 Key 可见的模型。适合在配置客户端前检查模型 ID 和分组。

## Request {#请求参数}

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |

使用 GET，无需请求体。需要 Gemini 格式时，使用 [Gemini 模型列表](./gemini-models/)。

## Responses {#成功响应}

读取 \`data[].id\`，用返回的完整字符串填写客户端的模型 ID。下方只展示部分字段。

### 返回示例 · HTTP 200

~~~json
{
  "object": "list",
  "data": [{"id":"gpt-5.6-sol","object":"model"}]
}
~~~

若返回空数组，检查 Key 所属分组和模型限制。模型可见后，再核对需要的[接口与参数](./overview.html)。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~bash [cURL]
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl -sS --fail-with-body --max-time 30 https://ai.exrobottech.com/v1/models \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}"
)
~~~

~~~python [Python]
import json
from getpass import getpass
from urllib.request import Request, urlopen

key = getpass("EXAI API Key: ")
req = Request("https://ai.exrobottech.com/v1/models",
              headers={"Authorization": "Bearer " + key})
with urlopen(req, timeout=30) as response:
    for item in json.load(response)["data"]:
        print(item["id"])
~~~

:::

</aside>
</div>
`;export{n as default};
