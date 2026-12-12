const t=`---
title: 接口总览
aside: false
---

<script setup>
import ApiDirectory from "../.vitepress/theme/ApiDirectory.vue"
import { onMounted } from 'vue'
import { withBase } from 'vitepress'
onMounted(() => {
  const target = { '#first-call': 'chat.html', '#_2': 'chat.html', '#openai-responses': 'responses.html', '#anthropic-messages': 'messages.html', '#_5': 'errors.html', '#_4': 'gpt-image/' }[location.hash]
  if (target) location.replace(withBase('/api/' + target))
})
<\/script>

<ApiDirectory />
`;export{t as default};
