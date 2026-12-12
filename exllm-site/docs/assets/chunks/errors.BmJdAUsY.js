const t=`# 排查错误

<table>
<thead>
<tr>
<th>HTTP</th>
<th>含义</th>
<th>处理</th>
</tr>
</thead>
<tbody>
<tr>
<td>401</td>
<td>Key 缺失、错误或已删除</td>
<td>重新复制个人 Key</td>
</tr>
<tr>
<td>403</td>
<td>无模型权限</td>
<td>确认控制台模型广场和账号状态</td>
</tr>
<tr>
<td>404</td>
<td>模型不存在或未开放</td>
<td>确认模型名是否在可用列表</td>
</tr>
<tr>
<td>429</td>
<td>请求受限</td>
<td>根据错误详情调整请求频率或稍后重试</td>
</tr>
<tr>
<td>503</td>
<td>暂无可用渠道</td>
<td>核对模型和 Key 分组，仍失败时联系管理员</td>
</tr>
<tr>
<td>500/502</td>
<td>网关或上游异常</td>
<td>稍后重试，持续出现时提供错误及时间供管理员核查</td>
</tr>
</tbody>
</table>
`;export{t as default};
