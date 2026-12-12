const n=`# 对话补全（Chat Completions）

把对话历史放在 \`messages\` 中，读取下一条助手回复。

<EndpointAddress method="POST" path="/v1/chat/completions" example="#request-example" />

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
| \`messages\` | 按顺序传入消息，每条包含角色和内容。 |

## 成功响应

\`choices[].message.content\` — 返回文本。工具调用位于 choices[].message.tool_calls。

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
    https://ai.exrobottech.com/v1/chat/completions \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}" \\
    -H 'Content-Type: application/json' \\
    -d '{"model":"gpt-5.6-sol","messages":[{"role":"user","content":"只回复 OK"}]}'
)
~~~

## 返回示例 · HTTP 200

~~~json
{
  "choices": [
    {
      "message": {
        "role": "assistant",
        "content": "OK"
      }
    }
  ]
}
~~~

</aside>
</div>
</div>

在[模型广场](https://ai.exrobottech.com/pricing)核对模型与分组。调用后可在[使用日志](/start/#usage)核对结果和费用。
`;export{n as default};
