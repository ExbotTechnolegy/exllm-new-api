const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# MiniMax-H3

<CopyApiMarkdown />
</div>

::: warning EXAI 暂未开放
以下为[上游接口参考](https://api-doc.aa.com.cn/zh/docs/api/ai-model/video/minimax/minimaxh3videogeneration)。当前可用模型见[视频模型列表](./video.md#模型)。
:::

支持文字、首尾帧和多素材参考。每次请求都要在 \`content\` 中提供一段非空文字。

## Request {#请求参数}

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看示例 ↓</a>

<details open class="schema">
<summary>BODY</summary>
<dl>
<dt>model <small>string</small><b>REQUIRED</b></dt>
<dd>固定为 <code>MiniMax-H3</code>。</dd>
<dt>content <small>object[]</small><b>REQUIRED</b></dt>
<dd>文字项使用 <code>type: text</code>，<code>text</code> 最多 7,000 个字符。</dd>
<dt>resolution <small>string</small><b>REQUIRED</b></dt>
<dd><code>768P</code> 或 <code>2K</code>。</dd>
<dt>duration <small>integer</small><b>REQUIRED</b></dt>
<dd>视频时长，4–15 秒。</dd>
<dt>ratio <small>string</small></dt>
<dd>纯文字生成时必填。可选 <code>21:9</code>、<code>16:9</code>、<code>4:3</code>、<code>1:1</code>、<code>3:4</code> 或 <code>9:16</code>。首尾帧模式由图片决定宽高比。</dd>
</dl>
</details>

### 素材类型

| 素材 | type | role |
| --- | --- | --- |
| 首帧或尾帧 | \`image_url\` | \`first_frame\` 或 \`last_frame\` |
| 参考图，最多 9 张 | \`image_url\` | \`reference_image\` |
| 参考视频，最多 3 段 | \`video_url\` | \`reference_video\` |
| 参考音频，最多 3 段 | \`audio_url\` | \`reference_audio\` |

首尾帧和参考素材分开使用。请求体合计最多 64 MB。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

### 请求体示例

::: code-group

~~~json [文字生成]
{
  "model": "MiniMax-H3",
  "content": [
    {
      "type": "text",
      "text": "日出时，一叶小舟穿过湖面的薄雾。"
    }
  ],
  "resolution": "768P",
  "duration": 5,
  "ratio": "16:9"
}
~~~

~~~json [图片首帧]
{
  "model": "MiniMax-H3",
  "content": [
    {
      "type": "text",
      "text": "镜头缓慢推进，水面泛起涟漪。"
    },
    {
      "type": "image_url",
      "role": "first_frame",
      "image_url": {
        "url": "https://example.com/lake.jpg"
      }
    }
  ],
  "resolution": "768P",
  "duration": 5,
  "ratio": "adaptive"
}
~~~

:::

</aside>
</div>
`;export{n as default};
