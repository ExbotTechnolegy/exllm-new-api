const e=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# Seedance 2.5

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" />

用参考图控制画面风格，或接着已有视频生成后续镜头。

## 请求参数

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看调用示例 ↓</a>

| 参数 | 填写内容 |
| --- | --- |
| \`model\` | \`volc05/seedance-2-5-tj\` |
| \`duration\` | 显式填写 4–30 的整数秒数 |
| \`resolution\` | \`480p\`、\`720p\`、\`1080p\`、\`4k\` |

## 参考生成与延长

参考生成时，\`reference_image\` 用于提供视觉参考。若要指定第一帧，请用 \`first_frame\` 并设 \`ratio: "adaptive"\`。

延长视频时，传入 \`reference_video\`，设置 \`omni_reference_task_type: "extend"\` 和 \`ratio: "adaptive"\`。提示词写清楚是向前还是向后延长。带参考视频的单价请在[模型广场](https://ai.exrobottech.com/pricing)查看。

## 提交与查结果

1. 在[控制台](https://ai.exrobottech.com/keys)创建「视频模型」分组的个人 Key。
2. 将示例里的 \`example.com\` 地址换成可直接访问的素材链接。用下面的 JSON 替换[创建视频任务](./video.md#request-example)的 cURL 请求体，保留请求头。
3. 复制返回的 \`data.task_id\`，[查询任务](./video-task.md)直到状态为 \`succeeded\`，从 \`data.urls[0]\` 下载视频。

当前 \`volc05\` 渠道不支持自动时长和视频编辑。省略时长可能会传入 \`-1\`，请直接填写秒数。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~json [参考图]
{
  "model": "volc05/seedance-2-5-tj",
  "content": [
    {
      "type": "text",
      "text": "参考图片的水彩风格，生成清晨的河岸。"
    },
    {
      "type": "image_url",
      "role": "reference_image",
      "image_url": {
        "url": "https://example.com/reference_image.jpg"
      }
    }
  ],
  "omni_reference_task_type": "reference",
  "duration": 8,
  "resolution": "720p"
}
~~~

~~~json [视频延长]
{
  "model": "volc05/seedance-2-5-tj",
  "content": [
    {
      "type": "text",
      "text": "向后延长镜头，小船驶出画面。"
    },
    {
      "type": "video_url",
      "role": "reference_video",
      "video_url": {
        "url": "https://example.com/reference_video.mp4"
      }
    }
  ],
  "omni_reference_task_type": "extend",
  "ratio": "adaptive",
  "duration": 5,
  "resolution": "720p"
}
~~~

:::

</aside>
</div>
`;export{e as default};
