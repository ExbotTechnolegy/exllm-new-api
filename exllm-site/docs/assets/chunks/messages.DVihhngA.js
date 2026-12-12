const n=`# Claude 消息（Anthropic Messages）

按 Anthropic 消息格式发起请求，在 \`content\` 中读取文本块。

<EndpointAddress method="POST" path="/v1/messages" example="#request-example" />

<div class="api-reference">
<div class="api-reference-grid">
<section class="api-reference-fields">

## 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |
| \`Content-Type\` | \`application/json\` |
| \`anthropic-version\` | \`2023-06-01\` |

## 请求参数

| 字段 | 说明 |
| --- | --- |
| \`model\` | 模型 ID，示例使用 \`claude-sonnet-4-6\`。 |
| \`max_tokens\` | 允许生成的最大 token 数。 |
| \`messages\` | 按顺序传入消息，每条包含角色和内容。 |

## 成功响应

\`content[].text\` — 读取类型为 text 的内容块。

</section>
<aside class="api-reference-examples" aria-label="调用示例">

## 请求示例 {#request-example}

在 Bash 或 Zsh 中执行，按提示输入 \`claude-max-code\` 分组的 Key。

~~~bash
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl --silent --show-error --fail-with-body --max-time 60 \\
    https://ai.exrobottech.com/v1/messages \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}" \\
    -H 'Content-Type: application/json' \\
    -H 'anthropic-version: 2023-06-01' \\
    -d '{"model":"claude-sonnet-4-6","max_tokens":32,"messages":[{"role":"user","content":"只回复 OK"}]}'
)
~~~

## 返回示例 · HTTP 200

~~~json
{
  "content": [
    {
      "type": "text",
      "text": "OK"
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
