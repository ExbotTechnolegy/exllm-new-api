import { arrayBufferToBase64Url } from '@/lib/passkey'

import type { TokenModel } from '../api'

// Some media and embedding models also advertise a chat endpoint.
const nonChatModel =
  /(?:^|[-_./:])(?:images?|imagen|nano[-_]?banana|embeddings?|embed|audio|speech|tts|whisper|transcribe|realtime|video|veo|sora|rerank(?:er)?|moderation)(?:$|[-_./:]|\d)/i

export function buildCCSwitchImport(
  endpoint: string,
  name: string,
  key: string,
  models: TokenModel[]
) {
  const native = new Set<string>()
  const chat = new Set<string>()
  const responses = new Set<string>()
  const messages = new Set<string>()
  for (const model of models) {
    const id = model.id?.trim()
    const types = model.supported_endpoint_types
    if (!id || !Array.isArray(types)) continue
    if (
      nonChatModel.test(id) ||
      types.some((type) =>
        [
          'image-generation',
          'openai-video',
          'embeddings',
          'jina-rerank',
        ].includes(type)
      )
    ) {
      continue
    }
    if (types.includes('gemini')) native.add(id)
    if (types.includes('openai')) chat.add(id)
    if (types.includes('openai-response')) responses.add(id)
    if (types.includes('anthropic')) messages.add(id)
  }

  // Antigravity uses one protocol for the whole gateway. On a tie prefer
  // native Gemini for Gemini keys and Chat Completions for mixed families.
  const useNative =
    native.size > chat.size ||
    (native.size === chat.size && [...native].every((id) => /gemini/i.test(id)))
  const ids = [...(useNative ? native : chat)]
  const params = new URLSearchParams({
    resource: 'provider',
    name,
    endpoint,
    configFormat: 'json',
    enabled: 'true',
  })
  let appName: string
  let config: object
  if (ids.length) {
    appName = 'Antigravity CLI'
    params.set('app', 'agy')
    params.set('apiFormat', useNative ? 'gemini_native' : 'openai_chat')
    params.set('model', ids[0])
    // agy can infer the context window only for these three families.
    // /v1/models has no context metadata, so supply an editable client budget.
    const custom = ids.filter((id) => !/gemini|gpt|claude/i.test(id))
    const modelOptions = custom.length
      ? Object.fromEntries(custom.map((id) => [id, { maxTokens: 32768 }]))
      : undefined
    config = {
      env: { GEMINI_API_KEY: key },
      gateway: { models: ids, defaultModel: ids[0], modelOptions },
    }
  } else if (responses.size && responses.size >= messages.size) {
    appName = 'Codex'
    params.set('app', 'codex')
    params.set('apiFormat', 'openai_responses')
    params.set('endpoint', `${endpoint}/v1`)
    params.set('model', [...responses][0])
    config = { auth: { OPENAI_API_KEY: key } }
  } else if (messages.size) {
    appName = 'Claude Code'
    params.set('app', 'claude')
    params.set('apiFormat', 'anthropic')
    const available = [...messages]
    params.set('model', available[0])
    for (const slot of ['haiku', 'sonnet', 'opus', 'fable']) {
      const match = available.find((id) => id.toLowerCase().includes(slot))
      params.set(`${slot}Model`, match ?? available[0])
    }
    config = { env: { ANTHROPIC_AUTH_TOKEN: key } }
  } else {
    return null
  }

  params.set(
    'config',
    arrayBufferToBase64Url(
      new TextEncoder().encode(JSON.stringify(config)).buffer
    )
  )
  return { url: `ccswitch://v1/import?${params}`, appName }
}
