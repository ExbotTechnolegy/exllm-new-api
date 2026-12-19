const e=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 查询素材资产信息

<CopyApiMarkdown />
</div>

::: warning EXAI 暂未开放
以下为[上游接口参考](https://api-doc.aa.com.cn/zh/docs/api/ai-model/video/doubao/tag-b2dfb235/post-api-v1-seedance-2-0-portrait-getasset)。请勿将 EXAI 的 Key 发送到上游。
:::

\`POST\` \`/api/v1/seedance/2.0/portrait/GetAsset\`

按素材 ID 查询预处理状态、所属组和文件信息。创建素材后，用这个接口确认处理结果。

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看示例 ↓</a>

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <上游 API Key>\` |
| \`Content-Type\` | \`application/json\` |

### 请求体

<details open class="schema">
<summary>BODY</summary>
<dl>
<dt>Id <small>string</small><b>REQUIRED</b></dt>
<dd>素材 ID，取自创建素材资产返回的 <code>Result.Id</code>。</dd>
<dt>from <small>string</small><b>REQUIRED</b></dt>
<dd>素材库所属渠道。可填 <code>default</code>、<code>volce-01</code>、<code>volce-02</code>、<code>volce-03</code>、<code>volce-04</code>。同一组的操作请使用一致的渠道。</dd>
</dl>
</details>

## Responses {#成功响应}

\`Status\` 表示当前处理状态。处理失败时，查看 \`Error.Code\` 和 \`Error.Message\`。

| 字段 | 含义 |
| --- | --- |
| \`ResponseMetadata.RequestId\` | 本次请求的标识。 |
| \`ResponseMetadata.Action\` | 本次操作，值为 \`GetAsset\`。 |
| \`ResponseMetadata.Version\`、\`Service\`、\`Region\` | 接口版本、服务和区域。 |
| \`Result.Id\` | 素材 ID。 |
| \`Result.GroupId\` | 所属素材组的 ID。 |
| \`Result.Name\`、\`URL\`、\`AssetType\` | 文件名称、地址和类型。 |
| \`Result.Status\`、\`Error\` | 处理状态及错误详情。 |
| \`Result.CreateTime\`、\`UpdateTime\`、\`ProjectName\` | 创建时间、更新时间和项目名称。 |

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

### 请求示例

::: code-group

~~~bash [cURL]
curl --fail-with-body -sS \\
  "\${UPSTREAM_BASE_URL}/api/v1/seedance/2.0/portrait/GetAsset" \\
  -H "Authorization: Bearer $UPSTREAM_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
  "Id": "asset_example",
  "from": "default"
}'
~~~

~~~python [Python]
import os
import requests

base = os.environ["UPSTREAM_BASE_URL"].rstrip("/")
key = os.environ["UPSTREAM_API_KEY"]
payload = {
    "Id": "asset_example",
    "from": "default"
}
response = requests.post(
    base + "/api/v1/seedance/2.0/portrait/GetAsset",
    headers={"Authorization": "Bearer " + key},
    json=payload,
    timeout=60,
)
response.raise_for_status()
print(response.json()["Result"])
~~~

~~~json [JSON]
{
  "Id": "asset_example",
  "from": "default"
}
~~~

:::

示例中的 \`UPSTREAM_BASE_URL\` 为上游服务地址（不含路径），\`UPSTREAM_API_KEY\` 为对应的上游密钥。请替换示例中的 ID。

### 返回示例 · HTTP 200

~~~json
{
  "ResponseMetadata": {
    "RequestId": "req_example",
    "Action": "GetAsset",
    "Version": "<版本>",
    "Service": "<服务>",
    "Region": "<区域>"
  },
  "Result": {
    "Id": "asset_example",
    "Name": "角色正面照",
    "URL": "https://example.com/portrait.png",
    "AssetType": "Image",
    "GroupId": "group_example",
    "Status": "<处理状态>",
    "Error": {
      "Code": "",
      "Message": ""
    },
    "CreateTime": "2026-12-19T02:00:00Z",
    "UpdateTime": "2026-12-19T02:01:00Z",
    "ProjectName": "example"
  }
}
~~~

</aside>
</div>
`;export{e as default};
