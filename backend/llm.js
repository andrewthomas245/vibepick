/* =====================================================================
   VibePick — shared OpenAI-compatible LLM client.

   One place for provider config (LLM_API_KEY / LLM_BASE_URL / LLM_MODEL),
   one fetch path, one timeout. Works with OpenAI, Groq, OpenRouter,
   Ollama, anything speaking chat completions. Returns null on any
   failure so callers can fall back gracefully.
   ===================================================================== */

const DEFAULT_BASE = 'https://api.groq.com/openai/v1'
const DEFAULT_MODEL = 'openai/gpt-oss-120b'
const TIMEOUT_MS = 12000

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

  try {
    let response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    })
    // Rate limits (free tiers burst easily with parallel finds): honor
    // Retry-After once before giving up and letting callers fall back.
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after'))
      await new Promise((resolve) => setTimeout(resolve, retryAfter > 0 ? Math.min(retryAfter * 1000, 5000) : 1500))
      response = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      })
    }
    if (!response.ok) return null
    const data = await response.json()
    const text = String(data.choices?.[0]?.message?.content || '').trim()
    return text || null
  } catch {
    return null
  }
}
