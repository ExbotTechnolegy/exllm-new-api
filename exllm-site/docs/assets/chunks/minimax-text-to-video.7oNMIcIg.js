const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# MiniMax 文生视频

<CopyApiMarkdown />
</div>

::: warning EXAI 暂未开放
以下为[上游接口参考](https://api-doc.aa.com.cn/zh/docs/api/ai-model/video/minimax/post-api-v1-video-generation-436063411)。当前可用模型见[视频模型列表](./video.md#模型)。
:::

用文字描述画面，选择海螺模型、生成时长和分辨率。

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看示例 ↓</a>

<details open class="schema">
<summary>BODY</summary>
<dl>
<dt>_action <small>string</small><b>REQUIRED</b></dt>
<dd>固定为 <code>t2v</code>。</dd>
<dt>model <small>string</small></dt>
<dd><code>minimax-hailuo-02</code> 或 <code>minimax-hailuo-2.3</code>。</dd>
<dt>prompt <small>string</small><b>REQUIRED</b></dt>
<dd>提示词，最多 2,000 个字符。</dd>
<dt>duration <small>integer</small></dt>
<dd>6 秒或 10 秒，默认 6 秒。</dd>
<dt>resolution <small>string</small></dt>
<dd>默认 <code>768p</code>。选择 <code>1080p</code> 时，时长为 6 秒。</dd>
<dt>promptOptimizer <small>boolean</small></dt>
<dd>自动优化提示词，默认开启。</dd>
<dt>fastPretreatment <small>boolean</small></dt>
<dd>加快提示词优化，默认关闭。</dd>
<dt>aigcWatermark <small>boolean</small></dt>
<dd>添加水印，默认关闭。</dd>
</dl>
</details>



</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

### 请求体示例

::: code-group

~~~json [文字生成]
{
  "_action": "t2v",
  "model": "minimax-hailuo-2.3",
  "prompt": "日出时，一叶小舟穿过湖面的薄雾。",
  "duration": 6,
  "resolution": "768p"
}
~~~

:::

</aside>
</div>
`;export{n as default};
