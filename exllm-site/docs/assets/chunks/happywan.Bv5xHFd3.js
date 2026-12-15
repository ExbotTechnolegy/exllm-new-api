const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# HappyWan 与 Prime

<CopyApiMarkdown />
</div>

<EndpointAddress method="POST" path="/api/v1/video/generation" />

两款模型共用一套参数。切换模型时修改 \`model\`，每次提交生成一条视频。

## 请求参数

<span class="mime-type">APPLICATION/JSON</span> <a class="mobile-sample-link" href="#request-example">查看调用示例 ↓</a>

| 参数 | 填写内容 |
| --- | --- |
| \`model\` | \`happywan-tj\` 或 \`happywan-prime-tj\` |
| \`duration\` | 4–45 秒，默认 5 秒 |
| \`resolution\` | \`480p\`、\`720p\`、\`1080p\`，默认 \`720p\` |

## 文字与多素材参考

\`content\` 至少包含一项 \`text\`。参考图用 \`reference_image\`，音频用 \`reference_audio\`，视频用 \`reference_video\`。最多 50 张图、10 段视频和 10 段音频。

单张参考图不超过 30 MB，边长 240–8000 像素。参考视频每段 2–45 秒，不超过 200 MB。音频需要搭配参考图或参考视频。

## 提交与查结果

1. 在[控制台](https://ai.exrobottech.com/keys)创建「视频模型」分组的个人 Key。
2. 将示例里的 \`example.com\` 地址换成可直接访问的素材链接。用下面的 JSON 替换[创建视频任务](./video.md#request-example)的 cURL 请求体，保留请求头。
3. 复制返回的 \`data.task_id\`，[查询任务](./video-task.md)直到状态为 \`succeeded\`，从 \`data.urls[0]\` 下载视频。

首帧、首尾帧与参考素材不能混用。只有传入参考视频时才能使用 \`adaptive\`。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~json [文字生成]
{
  "model": "happywan-tj",
  "content": [
    {
      "type": "text",
      "text": "一只白鹭从浅滩起飞，镜头跟随它掠过水面。"
    }
  ],
  "duration": 5,
  "resolution": "720p",
  "ratio": "16:9"
}
~~~

~~~json [图片与音频]
{
  "model": "happywan-prime-tj",
  "content": [
    {
      "type": "text",
      "text": "按照音乐节奏，让图中的纸船在水面轻轻起伏。"
    },
    {
      "type": "image_url",
      "role": "reference_image",
      "image_url": {
        "url": "https://example.com/reference_image.jpg"
      }
    },
    {
      "type": "audio_url",
      "role": "reference_audio",
      "audio_url": {
        "url": "https://example.com/reference_audio.mp3"
      }
    }
  ],
  "omni_reference_task_type": "reference",
  "duration": 6,
  "resolution": "720p"
}
~~~

:::

</aside>
</div>
`;export{n as default};
