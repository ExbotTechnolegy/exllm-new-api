const e=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 创建素材资产

<CopyApiMarkdown />
</div>

::: warning EXAI 暂未开放
以下为[上游接口参考](https://api-doc.aa.com.cn/zh/docs/api/ai-model/video/doubao/tag-b2dfb235/post-api-v1-seedance-2-0-portrait-createasset)。请勿将 EXAI 的 Key 发送到上游。
:::

\`POST\` \`/api/v1/seedance/2.0/portrait/CreateAsset\`

将一份图片、视频或音频放入指定素材组。提交后会排队处理，视频通常耗时更长。

### 文件要求

每次传一个可公开读取的文件网址。此处只接受 URL，不能填写 Base64 或本机文件路径。

| 类型 | 格式 | 大小与时长 |
| --- | --- | --- |
| <span style="white-space:nowrap">图片</span> | JPEG、PNG、WebP、BMP、TIFF、GIF、HEIC、HEIF | 小于 30 MB |
| <span style="white-space:nowrap">视频</span> | MP4、MOV | 不超过 50 MB，2–15 秒 |
| <span style="white-space:nowrap">音频</span> | WAV、MP3 | 不超过 15 MB，2–15 秒 |

图片宽、高均须大于 300 且小于 6,000 像素，宽高比大于 0.4 且小于 2.5。

视频支持 480p、720p，帧率 24–60 fps。宽、高各为 300–6,000 像素，宽高比 0.4–2.5，总像素数 409,600–927,408。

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
<dt>GroupId <small>string</small><b>REQUIRED</b></dt>
<dd>要加入的素材组 ID。可以先<a href="./seedance-create-asset-group.html">创建素材资产组合</a>。</dd>
<dt>URL <small>string</small><b>REQUIRED</b></dt>
<dd>文件的公开访问地址，字段名全部大写。</dd>
<dt>Name <small>string</small></dt>
<dd>素材名称，最多 64 个字符。用于检索素材，不会作为提示词传给模型。</dd>
<dt>AssetType <small>string</small><b>REQUIRED</b></dt>
<dd>图片用 <code>Image</code>，视频用 <code>Video</code>，音频用 <code>Audio</code>。</dd>
<dt>from <small>string</small><b>REQUIRED</b></dt>
<dd>素材库所属渠道。可填 <code>default</code>、<code>volce-01</code>、<code>volce-02</code>、<code>volce-03</code>、<code>volce-04</code>。同一组的操作请使用一致的渠道。</dd>
</dl>
</details>

## Responses {#成功响应}

保存素材 ID，下一步用它[查询素材资产信息](./seedance-get-asset.md)。拿到 ID 时，素材可能仍在处理中。

| 字段 | 含义 |
| --- | --- |
| \`ResponseMetadata.RequestId\` | 本次请求的标识。 |
| \`ResponseMetadata.Action\` | 本次操作，值为 \`CreateAsset\`。 |
| \`ResponseMetadata.Version\`、\`Service\`、\`Region\` | 接口版本、服务和区域。 |
| \`Result.Id\` | 素材 ID。 |

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

### 请求示例

::: code-group

~~~bash [cURL]
curl --fail-with-body -sS \\
  "\${UPSTREAM_BASE_URL}/api/v1/seedance/2.0/portrait/CreateAsset" \\
  -H "Authorization: Bearer $UPSTREAM_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
  "GroupId": "group_example",
  "URL": "https://example.com/portrait.png",
  "Name": "角色正面照",
  "AssetType": "Image",
  "from": "default"
}'
~~~

~~~python [Python]
import os
import requests

base = os.environ["UPSTREAM_BASE_URL"].rstrip("/")
key = os.environ["UPSTREAM_API_KEY"]
payload = {
    "GroupId": "group_example",
    "URL": "https://example.com/portrait.png",
    "Name": "角色正面照",
    "AssetType": "Image",
    "from": "default"
}
response = requests.post(
    base + "/api/v1/seedance/2.0/portrait/CreateAsset",
    headers={"Authorization": "Bearer " + key},
    json=payload,
    timeout=60,
)
response.raise_for_status()
print(response.json()["Result"])
~~~

~~~json [JSON]
{
  "GroupId": "group_example",
  "URL": "https://example.com/portrait.png",
  "Name": "角色正面照",
  "AssetType": "Image",
  "from": "default"
}
~~~

:::

示例中的 \`UPSTREAM_BASE_URL\` 为上游服务地址（不含路径），\`UPSTREAM_API_KEY\` 为对应的上游密钥。请替换示例中的组 ID 和文件地址。

### 返回示例 · HTTP 200

~~~json
{
  "ResponseMetadata": {
    "RequestId": "req_example",
    "Action": "CreateAsset",
    "Version": "<版本>",
    "Service": "<服务>",
    "Region": "<区域>"
  },
  "Result": {
    "Id": "asset_example"
  }
}
~~~

</aside>
</div>
`;export{e as default};
