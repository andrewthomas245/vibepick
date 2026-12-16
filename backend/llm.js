/* =====================================================================
   VibePick — shared OpenAI-compatible LLM client.

   One place for provider config (LLM_API_KEY / LLM_BASE_URL / LLM_MODEL),
   one fetch path, one timeout. Works with OpenAI, Groq, OpenRouter,
   Ollama, anything speaking chat completions. Returns null on any
   failure so callers can fall back gracefully.
   ===================================================================== */

const DEFAULT_BASE = 'https://api.groq.com/openai/v1'
const DEFAULT_MODEL = 'openai/gpt-oss-120b'
const TIMEOUT_MS = 15000
const MAX_RETRY_WAIT_MS = 12000

/** Parses Groq's Retry-After header (seconds, or durations like "1m30s"). */
function retryAfterMs(value) {
  if (value === null || value === undefined || value === '') return 0
  const text = String(value).trim()
  const numeric = Number(text)
  if (Number.isFinite(numeric)) return Math.max(0, numeric * 1000)
  let ms = 0
  const minutes = /(\d+(?:\.\d+)?)m/.exec(text)
  const seconds = /(\d+(?:\.\d+)?)s/.exec(text)
  if (minutes) ms += Number(minutes[1]) * 60000
  if (seconds) ms += Number(seconds[1]) * 1000
  return ms > 0 ? ms : 1500
}

export function llmConfigured() {
  return Boolean(process.env.LLM_API_KEY)
}

/**
 * Sends one chat completion. Returns the assistant's text content,
 * or null when unconfigured, timed out, or any error occurred.
 */
export async function llmChat(messages, options = {}) {
  const apiKey = process.env.LLM_API_KEY
  if (!apiKey) return null

  const base = (process.env.LLM_BASE_URL || DEFAULT_BASE).replace(/\/$/, '')
  const model = options.model || process.env.LLM_MODEL || DEFAULT_MODEL
  const body = {
    model,
    messages,
    temperature: options.temperature ?? 0.8,
    max_tokens: options.maxTokens ?? 400,
  }
  // gpt-oss models reason before answering; "low" effort keeps them
  // fast for short structured tasks. (max_tokens must cover reasoning
  // too, so callers set generous caps.)
  if (model.includes('gpt-oss')) body.reasoning_effort = options.reasoningEffort ?? 'low'
  if (options.json) body.response_format = { type: 'json_object' }

  try {
    const send = () => fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    })
    let response = await send()

    // Free-tier friendly retry policy:
    // - 429 with a short Retry-After: wait once and retry.
    // - 429 with a long Retry-After (daily/request quota exhausted): fail
    //   immediately so we never burn extra requests or stall the user.
    // - 5xx: one short retry.
    if (response.status === 429) {
      const waitMs = retryAfterMs(response.headers.get('retry-after'))
      if (waitMs <= MAX_RETRY_WAIT_MS) {
        await new Promise((resolve) => setTimeout(resolve, waitMs))
        response = await send()
      }
    } else if (response.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 800))
      response = await send()
    }

    if (!response.ok) return null
    const data = await response.json()
    const text = String(data.choices?.[0]?.message?.content || '').trim()
    return text || null
  } catch {
    return null
  }
}
