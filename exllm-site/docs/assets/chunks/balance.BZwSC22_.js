const n=`<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 查询账户余额

<CopyApiMarkdown />
</div>

<EndpointAddress method="GET" path="/v1/user/balance" example="#request-example" />

使用 EXAI 个人 Key 查询所属账户的人民币余额。客户端选择 DeepSeek 余额查询方式时，也可以使用 \`GET /user/balance\`。

## Request {#请求参数}

### 请求头

| 名称 | 值 |
| --- | --- |
| \`Authorization\` | \`Bearer <个人 Key>\` |

使用 GET，无需请求体或用户 ID。返回 \`401\` 时，请检查 Key 是否有效，以及 \`Bearer\` 和 Key 之间是否有空格。

## Responses {#成功响应}

读取 \`balance_infos[0].total_balance\`，金额以字符串返回。账户有 100 元时，即使用限额 10 元的 Key 查询，结果仍为 100 元。

### 返回示例 · HTTP 200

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

::: code-group

~~~bash [cURL]
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl -sS --fail-with-body --max-time 30 https://ai.exrobottech.com/v1/user/balance \\
    -H "Authorization: Bearer \${EXBOT_API_KEY}"
)
~~~

~~~python [Python]
import json
from getpass import getpass
from urllib.request import Request, urlopen

key = getpass("EXAI API Key: ")
req = Request("https://ai.exrobottech.com/v1/user/balance",
              headers={"Authorization": "Bearer " + key})
with urlopen(req, timeout=30) as response:
    balance = json.load(response)["balance_infos"][0]
    print(balance["currency"], balance["total_balance"])
~~~

:::

</aside>
</div>
`;export{n as default};
