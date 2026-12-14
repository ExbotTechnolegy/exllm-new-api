const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 查询账户余额

<CopyApiMarkdown />
</div>

<EndpointAddress method="GET" path="/v1/user/balance" example="#request-example" />

使用 EXAI 个人 Key 查询所属账户的人民币余额。客户端选择 DeepSeek 余额查询方式时，也可以使用 \`GET /user/balance\`。

## 请求头

| 名称 | 填写内容 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |

无需请求体或用户 ID。持有有效 Key 的人可以看到整个账户的余额。例如，账户有 100 元，即使 Key 限额为 10 元，查询结果仍为 100 元。

## 如何读取余额

读取 \`balance_infos[0].total_balance\`，金额以字符串返回。示例中账户余额为 100 元。

~~~json
{
  "is_available": true,
  "balance_infos": [{
    "currency": "CNY",
    "total_balance": "100.00",
    "granted_balance": "0.00",
    "topped_up_balance": "100.00"
  }]
}
~~~

\`is_available\` 表示账户余额是否大于零。实际调用还受 Key 限额和模型权限约束。

EXAI 将充值和赠金合并使用。为兼容客户端，\`granted_balance\` 固定为 \`"0.00"\`，\`topped_up_balance\` 与总余额相同。请以充值记录核对实付金额。

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

~~~bash
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl -sS --fail-with-body https://ai.exrobottech.com/v1/user/balance \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}"
)
~~~

返回 \`401\` 时，请检查个人 Key 是否有效，且 \`Bearer\` 与 Key 之间有一个空格。

</aside>
</div>
`;export{n as default};
