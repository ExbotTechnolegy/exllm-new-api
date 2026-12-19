const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# MiniMax 图生视频

<CopyApiMarkdown />
</div>

::: warning EXAI 暂未开放
以下为[上游接口参考](https://api-doc.aa.com.cn/zh/docs/api/ai-model/video/minimax/post-api-v1-video-generation-436657916)。当前可用模型见[视频模型列表](./video.md#模型)。
:::

用一张图片作为第一帧，描述希望画面发生的变化。

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看示例 ↓</a>

<details open class="schema">
<summary>BODY</summary>
<dl>
<dt>_action <small>string</small><b>REQUIRED</b></dt>
<dd>固定为 <code>i2v</code>。</dd>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>单图首帧可用 <code>minimax-hailuo-2.3</code> 或 <code>minimax-hailuo-2.3-fast</code>。</dd>
<dt>image.imageUrl <small>string</small></dt>
<dd>单图首帧必填。提供可公开访问的图片链接。</dd>
<dt>prompt <small>string</small></dt>
<dd>提示词，最多 2,000 个字符。</dd>
<dt>resolution <small>string</small></dt>
<dd>默认 <code>768p</code>。选择 <code>1080p</code> 时，时长为 6 秒。</dd>
</dl>
</details>

### 图片要求

图片支持 JPG、JPEG、PNG 和 WebP，文件小于 20 MB，短边大于 300 像素，宽高比在 2:5 到 5:2 之间。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

### 请求体示例

::: code-group

~~~json [单图首帧]
{
  "_action": "i2v",
  "model": "minimax-hailuo-2.3",
  "image": {
    "imageUrl": "https://example.com/lake.jpg"
  },
  "prompt": "镜头缓慢推进，水面泛起涟漪。",
  "resolution": "768p"
}
~~~

:::

</aside>
</div>
`;export{n as default};
