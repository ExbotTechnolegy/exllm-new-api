const n=`---
title: 获取模型列表（Gemini）
---

<!-- #region reference -->
<div class="api-reference-grid text-endpoint">
<section class="api-reference-fields">
<div class="endpoint-heading">

# 查询可用模型（Gemini）

<CopyApiMarkdown />
</div>

<EndpointAddress method="GET" path="/v1beta/models" example="#request-example" />

查询当前 Key 可见的 Gemini 模型。结果受分组和模型限制影响。

## Request {#请求参数}

### 请求头

| 名称 | 值 |
| --- | --- |
| \`x-goog-api-key\` | \`<个人 Key>\` |

填写在[控制台](https://ai.exrobottech.com/keys)创建的个人 API Key。此接口无需请求体。

<span id="响应体"></span>

## Responses {#成功响应}

| 字段 | 如何读取 |
| --- | --- |
| \`models[].name\` | 调用时使用的模型 ID。 |
| \`models[].displayName\` | 网关当前返回与模型 ID 相同的显示名称。 |
| \`nextPageToken\` | 当前为 \`null\`，一次返回列表。 |

列表为空时，请核对 Key 所属分组与模型限制。[查常见错误](/api/errors.html)

### 返回示例 · HTTP 200

~~~json
{
  "models": [
    {
      "name": "gemini-3.1-flash-image",
      "displayName": "gemini-3.1-flash-image"
    }
  ],
  "nextPageToken": null
}
~~~

</section>
<aside class="api-reference-examples" id="request-example" aria-label="请求示例">

::: code-group

~~~bash [cURL]
(
  printf 'EXAI API Key: '
  IFS= read -r -s EXBOT_API_KEY || exit 1
  printf '\\n'
  curl --silent --show-error --fail-with-body \\
    'https://ai.exrobottech.com/v1beta/models' \\
    -H "x-goog-api-key: \${EXBOT_API_KEY:?请先输入个人 Key}"
)
~~~

~~~python [Python]
import getpass
import json
from urllib.request import Request, urlopen

request = Request(
    "https://ai.exrobottech.com/v1beta/models",
    headers={"x-goog-api-key": getpass.getpass("EXAI API Key: ")},
)
with urlopen(request, timeout=30) as response:
    print(json.load(response)["models"])
~~~

~~~javascript [JavaScript]
const response = await fetch("https://ai.exrobottech.com/v1beta/models", {
  headers: { "x-goog-api-key": process.env.EXBOT_API_KEY },
});
if (!response.ok) throw new Error(await response.text());
console.log((await response.json()).models);
~~~

~~~go [Go]
package main

import (
    "fmt"
    "io"
    "log"
    "net/http"
    "os"
)

func main() {
    req, err := http.NewRequest("GET", "https://ai.exrobottech.com/v1beta/models", nil)
    if err != nil { log.Fatal(err) }
    req.Header.Set("x-goog-api-key", os.Getenv("EXBOT_API_KEY"))
    res, err := http.DefaultClient.Do(req)
    if err != nil { log.Fatal(err) }
    defer res.Body.Close()
    fmt.Println(res.Status)
    if _, err := io.Copy(os.Stdout, res.Body); err != nil { log.Fatal(err) }
}
~~~

~~~java [Java]
import java.net.URI;
import java.net.http.*;

class Main {
    public static void main(String[] args) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("https://ai.exrobottech.com/v1beta/models"))
            .header("x-goog-api-key", System.getenv("EXBOT_API_KEY"))
            .GET().build();
        var result = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
        System.out.println(result.statusCode());
        System.out.println(result.body());
    }
}
~~~

~~~csharp [C#]
using System;
using System.Net.Http;

using var client = new HttpClient();
client.DefaultRequestHeaders.Add("x-goog-api-key", Environment.GetEnvironmentVariable("EXBOT_API_KEY"));
using var result = await client.GetAsync("https://ai.exrobottech.com/v1beta/models");
Console.WriteLine(result.StatusCode);
Console.WriteLine(await result.Content.ReadAsStringAsync());
~~~

:::

cURL 和 Python 示例会提示输入 Key。其他语言从环境变量 \`EXBOT_API_KEY\` 读取，JavaScript 示例在 Node.js 中运行。返回示例仅展示主要字段。

</aside>
</div>

[接口总览](/api/overview.html) · [下一页：Gemini 生图](/api/gemini-image/)
<!-- #endregion reference -->
`;export{n as default};
