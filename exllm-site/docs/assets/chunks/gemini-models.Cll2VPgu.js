const n=`---
title: 获取模型列表（Gemini）
---

<!-- #region reference -->
<div class="endpoint-heading">

# 查询可用模型（Gemini）

<CopyApiMarkdown />
</div>


<div class="api-endpoint @container">
<div class="flex flex-col gap-x-6 gap-y-4 @4xl:flex-row @4xl:items-start">
<section class="min-w-0 flex-1" aria-label="接口参数">
<EndpointAddress method="GET" path="/v1beta/models" example="#request-example" />

## 请求头

<div class="text-sm border-t py-4 first:border-t-0">
<div class="flex flex-wrap items-center gap-3 not-prose"><strong><code>x-goog-api-key</code><span class="text-red-400" aria-label="必填">*</span></strong><span class="text-sm font-mono text-fd-muted-foreground">string</span></div>

填写在[控制台](https://ai.exrobottech.com/keys)创建的个人 API Key。此接口无需请求体。

</div>

## 响应体

<details open class="api-response">
<summary><strong>200</strong><span>application/json</span></summary>

查询成功。返回当前 Key 可见的模型，结果受分组和模型限制影响。

<details open class="border px-3 py-2 rounded-lg">
<summary><code>models</code> · array&lt;object&gt;</summary>

- \`name\` · string，调用时使用的模型 ID。
- \`displayName\` · string，网关当前返回与模型 ID 相同的显示名称。

</details>

\`nextPageToken\` 当前为 \`null\`，一次返回列表。列表为空时，请核对 Key 所属分组与模型限制。[查常见错误](/api/errors.html)

</details>
</section>
<aside id="request-example" class="@4xl:sticky @4xl:top-[calc(var(--fd-docs-row-1,2rem)+1rem)] @4xl:w-[400px] api-samples" aria-label="请求与响应示例">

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

<div class="flex flex-col overflow-hidden rounded-xl border bg-fd-secondary my-4">
<div class="flex gap-3.5 text-fd-secondary-foreground overflow-x-auto px-4 not-prose"><strong>200</strong></div>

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

</div>

cURL 和 Python 示例会提示输入 Key。其他语言从环境变量 \`EXBOT_API_KEY\` 读取，JavaScript 示例在 Node.js 中运行。返回示例仅展示主要字段。

</aside>
</div>
</div>

[接口总览](/api/overview.html) · [下一页：Gemini 生图](/api/gemini-image/)
<!-- #endregion reference -->
`;export{n as default};
