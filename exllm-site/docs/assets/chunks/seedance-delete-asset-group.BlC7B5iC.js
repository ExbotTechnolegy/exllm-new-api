const e=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 删除指定素材组

<CopyApiMarkdown />
</div>

::: warning EXAI 暂未开放
以下为[上游接口参考](https://api-doc.aa.com.cn/zh/docs/api/ai-model/video/doubao/tag-b2dfb235/post-api-v1-seedance-2-0-portrait-deleteassetgroup)。请勿将 EXAI 的 Key 发送到上游。
:::

\`POST\` \`/api/v1/seedance/2.0/portrait/DeleteAssetGroup\`

删除整个素材组及组内所有素材。组内素材较多时，删除需要一些时间。

::: danger 删除后无法恢复
这会同时删除该组的全部素材。请先[核对组信息](./seedance-get-asset-group.md)。若只想删除一份素材，请用[删除单个素材资产](./seedance-delete-asset.md)。
:::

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
<dd>素材组 ID，取自创建素材资产组合返回的 <code>Result.Id</code>。</dd>
<dt>from <small>string</small><b>REQUIRED</b></dt>
<dd>素材库所属渠道。可填 <code>default</code>、<code>volce-01</code>、<code>volce-02</code>、<code>volce-03</code>、<code>volce-04</code>。同一组的操作请使用一致的渠道。</dd>
</dl>
</details>

## Responses {#成功响应}

删除成功时返回空对象 \`{}\`。

| 字段 | 含义 |
| --- | --- |
| \`ResponseMetadata.RequestId\` | 本次请求的标识。 |
| \`ResponseMetadata.Action\` | 本次操作，值为 \`DeleteAssetGroup\`。 |
| \`ResponseMetadata.Version\`、\`Service\`、\`Region\` | 接口版本、服务和区域。 |
| \`Result\` | 空对象。 |

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

### 请求示例

::: code-group

~~~bash [cURL]
curl --fail-with-body -sS \\
  "\${UPSTREAM_BASE_URL}/api/v1/seedance/2.0/portrait/DeleteAssetGroup" \\
  -H "Authorization: Bearer $UPSTREAM_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
  "Id": "group_example",
  "from": "default"
}'
~~~

~~~python [Python]
import os
import requests

base = os.environ["UPSTREAM_BASE_URL"].rstrip("/")
key = os.environ["UPSTREAM_API_KEY"]
payload = {
    "Id": "group_example",
    "from": "default"
}
response = requests.post(
    base + "/api/v1/seedance/2.0/portrait/DeleteAssetGroup",
    headers={"Authorization": "Bearer " + key},
    json=payload,
    timeout=60,
)
response.raise_for_status()
print(response.json()["Result"])
~~~

~~~json [JSON]
{
  "Id": "group_example",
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
    "Action": "DeleteAssetGroup",
    "Version": "<版本>",
    "Service": "<服务>",
    "Region": "<区域>"
  },
  "Result": {}
}
~~~

</aside>
</div>
`;export{e as default};
