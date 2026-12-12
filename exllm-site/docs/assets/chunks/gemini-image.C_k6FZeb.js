const n=`<div class="endpoint-heading">

# Gemini 生图

<CopyApiMarkdown />
</div>


通过 Gemini 原生接口请求图片。先创建一个分组为 **Gemini-生图**（<code>gemini-image</code>）的 [EXAI API Key](https://ai.exrobottech.com/keys)，并确认账号有可用余额。

| 模型 | 价格 |
| --- | --- |
| <code>gemini-3.1-flash-image</code> | [查看 Flash Image 单价](https://ai.exrobottech.com/pricing/gemini-3.1-flash-image?group=gemini-image) |
| <code>gemini-3-pro-image</code> | [查看 Pro Image 单价](https://ai.exrobottech.com/pricing/gemini-3-pro-image?group=gemini-image) |
| <code>gemini-nano-banana-2.1</code> | [查看 Nano Banana 2.1 单价](https://ai.exrobottech.com/pricing/gemini-nano-banana-2.1?group=gemini-image) |
| <code>gemini-nano-banana-3</code> | [查看 Nano Banana 3 单价](https://ai.exrobottech.com/pricing/gemini-nano-banana-3?group=gemini-image) |

## 1. 生成一张图

<EndpointAddress method="POST" path="/v1beta/models/{model}:generateContent" />

<div class="api-reference"><div class="api-reference-grid">
<section class="api-reference-fields">

| 字段 | 用法 |
| --- | --- |
| <code>{model}</code> | 模型 ID 写在 URL 中。示例使用 <code>gemini-3.1-flash-image</code>。 |
| <code>contents[].parts[].text</code> | 用文字描述要生成的图片。 |
| <code>generationConfig.responseModalities</code> | 示例设为 <code>["IMAGE"]</code>，请求图片输出。 |
| <code>generationConfig.candidateCount</code> | 示例请求 <code>1</code> 个结果。 |

首个请求可省略尺寸和画质。要指定宽高比、分辨率或参考图时，先确认当前型号与渠道支持的原生参数。

## 2. 读取图片返回

遍历 <code>candidates[].content.parts[]</code>，找到包含 <code>inlineData</code> 的图片项。响应示例中的图片数据已省略。



按 <code>inlineData.mimeType</code> 选择文件扩展名，解码 <code>inlineData.data</code> 保存图片。HTTP 200 时也可能只有文字或没有图片项，请检查各个 <code>parts</code> 和结束原因。

</section>
<aside class="api-reference-examples" aria-label="调用示例">

### 请求示例

在 Bash 或 Zsh 中复制整段。按提示粘贴分组对应的 Key，输入时不会回显。成功响应保存到 <code>gemini-image-result.json</code>。

~~~bash
(
  printf '请输入 EXAI API Key：'
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'

  curl --silent --show-error --fail-with-body --max-time 180 \\
    'https://ai.exrobottech.com/v1beta/models/gemini-3.1-flash-image:generateContent' \\
    -H "x-goog-api-key: \${EXBOT_API_KEY:?请先输入个人 Key}" \\
    -H 'Content-Type: application/json' \\
    -d '{
      "contents":[{"role":"user","parts":[{"text":"生成一张白色桌面上的蓝色陶瓷杯，柔和自然光。"}]}],
      "generationConfig":{"responseModalities":["IMAGE"],"candidateCount":1}
    }' \\
    --output gemini-image-result.json
)
~~~

### HTTP 200 示例

~~~json
{
  "candidates": [
    {
      "content": {
        "role": "model",
        "parts": [
          { "inlineData": { "mimeType": "image/png", "data": "<图片的 Base64 数据>" } }
        ]
      }
    }
  ]
}
~~~

</aside>
</div></div>

## 3. 报错时怎么查

模型不可用时，核对 URL 里的模型 ID、Key 分组和余额。超时时先查 [使用日志](../../start/#usage)，确认是否已有请求和费用，再决定是否重试。其他错误见 [API 排错](../errors.html)。

通过 API 调用按模型与分组计费。控制台生图的试用规则以工作台页面显示为准。
`;export{n as default};
