const n=`# 生成回复（Responses）

通过 \`input\` 提交输入，从 \`output\` 中读取模型的回复。

<EndpointAddress method="POST" path="/v1/responses" example="#request-example" />

<div class="api-reference">
<div class="api-reference-grid">
<section class="api-reference-fields">

## 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |
| \`Content-Type\` | \`application/json\` |

## 请求参数

| 字段 | 说明 |
| --- | --- |
| \`model\` | 模型 ID，示例使用 \`gpt-5.6-sol\`。 |
| \`input\` | 输入内容，示例传入一段文本。 |

## 成功响应

\`output[].content[].text\` — 遍历消息中的内容，读取类型为 output_text 的文本项。

</section>
<aside class="api-reference-examples" aria-label="调用示例">

## 请求示例 {#request-example}

在 Bash 或 Zsh 中执行，按提示输入 \`codex-plus\` 分组的 Key。

~~~bash
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl --silent --show-error --fail-with-body --max-time 60 \\
    https://ai.exrobottech.com/v1/responses \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}" \\
    -H 'Content-Type: application/json' \\
    -d '{"model":"gpt-5.6-sol","input":"只回复 OK"}'
)
~~~

## 返回示例 · HTTP 200

~~~json
{
  "output": [
    {
      "type": "message",
      "content": [
        {
          "type": "output_text",
          "text": "OK"
        }
      ]
    }
  ]
}
~~~

</aside>
</div>
</div>

在[模型广场](https://ai.exrobottech.com/pricing)核对模型与分组。调用后可在[使用日志](/start/#usage)核对结果和费用。

示例展示协议格式。此模型与渠道组合尚未完成带 Key 的调用验收。
`;export{n as default};
