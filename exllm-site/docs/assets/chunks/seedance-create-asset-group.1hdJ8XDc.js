const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 创建素材资产组合

<CopyApiMarkdown />
</div>

::: warning EXAI 暂未开放
以下为[上游接口参考](https://api-doc.aa.com.cn/zh/docs/api/ai-model/video/doubao/tag-b2dfb235/post-api-v1-seedance-2-0-virtual-portrait-createassetgroup)。请勿将 EXAI 的 Key 发送到上游。
:::

\`POST\` \`/api/v1/seedance/2.0/virtual-portrait/CreateAssetGroup\`

先创建一个虚拟人像素材组，取得组 ID，再把图片、视频或音频添加到组内。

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
<dt>Name <small>string</small><b>REQUIRED</b></dt>
<dd>素材组名称，最多 64 个字符。</dd>
<dt>Description <small>string</small></dt>
<dd>素材组描述，最多 300 个字符。</dd>
<dt>GroupType <small>string</small></dt>
<dd>虚拟人像素材组填 <code>AIGC</code>。</dd>
<dt>from <small>string</small><b>REQUIRED</b></dt>
<dd>素材库所属渠道。可填 <code>default</code>、<code>volce-01</code>、<code>volce-02</code>、<code>volce-03</code>、<code>volce-04</code>。同一组的操作请使用一致的渠道。</dd>
</dl>
</details>

## Responses {#成功响应}

保存组 ID。下一步[创建素材资产](./seedance-create-asset.md)时，把这个值填进 \`GroupId\`。

| 字段 | 含义 |
| --- | --- |
| \`ResponseMetadata.RequestId\` | 本次请求的标识。 |
| \`ResponseMetadata.Action\` | 本次操作，值为 \`CreateAssetGroup\`。 |
| \`ResponseMetadata.Version\`、\`Service\`、\`Region\` | 接口版本、服务和区域。 |
| \`Result.Id\` | 素材组 ID。 |

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

### 请求示例

::: code-group

~~~bash [cURL]
curl --fail-with-body -sS \\
  "\${UPSTREAM_BASE_URL}/api/v1/seedance/2.0/virtual-portrait/CreateAssetGroup" \\
  -H "Authorization: Bearer $UPSTREAM_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
  "Name": "角色设定",
  "Description": "主角的虚拟形象素材",
  "GroupType": "AIGC",
  "from": "default"
}'
~~~

~~~python [Python]
import os
import requests

base = os.environ["UPSTREAM_BASE_URL"].rstrip("/")
key = os.environ["UPSTREAM_API_KEY"]
payload = {
    "Name": "角色设定",
    "Description": "主角的虚拟形象素材",
    "GroupType": "AIGC",
    "from": "default"
}
response = requests.post(
    base + "/api/v1/seedance/2.0/virtual-portrait/CreateAssetGroup",
    headers={"Authorization": "Bearer " + key},
    json=payload,
    timeout=60,
)
response.raise_for_status()
print(response.json()["Result"])
~~~

~~~json [JSON]
{
  "Name": "角色设定",
  "Description": "主角的虚拟形象素材",
  "GroupType": "AIGC",
  "from": "default"
}
~~~

:::

示例中的 \`UPSTREAM_BASE_URL\` 为上游服务地址（不含路径），\`UPSTREAM_API_KEY\` 为对应的上游密钥。请替换示例中的名称和描述。

### 返回示例 · HTTP 200

~~~json
{
  "ResponseMetadata": {
    "RequestId": "req_example",
    "Action": "CreateAssetGroup",
    "Version": "<版本>",
    "Service": "<服务>",
    "Region": "<区域>"
  },
  "Result": {
    "Id": "group_example"
  }
}
~~~

</aside>
</div>
`;export{n as default};
