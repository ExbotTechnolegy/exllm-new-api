const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Seedance 2.0 系列

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" />

用首帧控制开场画面。再给一张尾帧，模型会生成从第一张图过渡到第二张图的视频。

## 请求参数

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看调用示例 ↓</a>

| 版本 | model | resolution |
| --- | --- | --- |
| 2.0 | \`volc05/seedance-2-0-tj\` | \`480p\`、\`720p\`、\`1080p\`、\`4k\` |
| Fast | \`volc05/seedance-2-0-fast-tj\` | \`480p\`、\`720p\` |
| Mini | \`volc05/seedance-2-0-mini-tj\` | \`480p\`、\`720p\` |

## 首帧与尾帧

\`duration\` 填 4–15 的整数秒数。首帧用 \`first_frame\`，尾帧用 \`last_frame\`。两张图尽量保持相同宽高比，避免尾帧被裁剪。

只有一张图时，用「首帧」示例。想改成纯文字生成，保留 \`text\` 一项即可。

## 提交与查结果

1. 在[控制台](https://ai.exrobottech.com/keys)创建「视频模型」分组的个人 Key。
2. 将示例里的 \`example.com\` 地址换成可直接访问的素材链接。用下面的 JSON 替换[创建视频任务](./video.md#request-example)的 cURL 请求体，保留请求头。
3. 复制返回的 \`data.task_id\`，[查询任务](./video-task.md)直到状态为 \`succeeded\`，从 \`data.urls[0]\` 下载视频。

Fast 和 Mini 收到分辨率错误时，先改成 \`720p\`。要输出 \`1080p\`，请选 2.0 标准版。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~json [首帧]
{
  "model": "volc05/seedance-2-0-fast-tj",
  "content": [
    {
      "type": "text",
      "text": "镜头沿着林间小路缓缓前进。"
    },
    {
      "type": "image_url",
      "role": "first_frame",
      "image_url": {
        "url": "https://example.com/first_frame.jpg"
      }
    }
  ],
  "duration": 5,
  "resolution": "720p"
}
~~~

~~~json [首尾帧]
{
  "model": "volc05/seedance-2-0-tj",
  "content": [
    {
      "type": "text",
      "text": "固定镜头，让花苞逐渐绽放。"
    },
    {
      "type": "image_url",
      "role": "first_frame",
      "image_url": {
        "url": "https://example.com/first_frame.jpg"
      }
    },
    {
      "type": "image_url",
      "role": "last_frame",
      "image_url": {
        "url": "https://example.com/last_frame.jpg"
      }
    }
  ],
  "duration": 6,
  "resolution": "1080p"
}
~~~

:::

</aside>
</div>
`;export{n as default};
