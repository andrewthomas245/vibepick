/* =====================================================================
   VibePick — shared OpenAI-compatible LLM client.

   One place for provider config (LLM_API_KEY / LLM_BASE_URL / LLM_MODEL),
   one fetch path, one timeout. Works with OpenAI, Groq, OpenRouter,
   Ollama, anything speaking chat completions.

   Failures are classified into VibePickError codes (llm_unavailable,
   llm_rate_limit, llm_auth, llm_timeout, llm_invalid_response) so the
   discovery pipeline can fail honestly instead of treating an outage as
   a successful recommendation.
   ===================================================================== */

import { VibePickError } from './errors.js'

const DEFAULT_BASE = 'https://api.groq.com/openai/v1'
const DEFAULT_MODEL = 'openai/gpt-oss-120b'
const DEFAULT_TIMEOUT_MS = 12000
// Keep both attempts inside the Vercel function's 30s budget, leaving
// room for catalogue verification after the LLM responds.
const RETRY_BUDGET_MS = 20000
const RETRY_DELAY_MS = 500
// A per-minute rate-limit reset can be a few seconds; a daily/request
// quota reset is much longer and fails fast without extra requests.
const MAX_429_WAIT_MS = 8000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function isTimeoutError(error) {
  return error?.name === 'TimeoutError' || error?.name === 'AbortError'
}

function logConfigError(detail) {
  console.error(`[llm] configuration error: ${detail}`)
}

/** Parses Groq's Retry-After header (seconds, or durations like "1m30s"). */
function retryAfterMs(value) {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text) return null
  const numeric = Number(text)
  if (Number.isFinite(numeric)) return Math.max(0, numeric * 1000)
  let ms = 0
  const hours = /(\d+(?:\.\d+)?)h/.exec(text)
  const minutes = /(\d+(?:\.\d+)?)m/.exec(text)
  const seconds = /(\d+(?:\.\d+)?)s/.exec(text)
  if (hours) ms += Number(hours[1]) * 3600000
  if (minutes) ms += Number(minutes[1]) * 60000
  if (seconds) ms += Number(seconds[1]) * 1000
  return ms > 0 ? ms : null
}

function configuredTimeout(options) {
  const raw = options.timeoutMs ?? process.env.LLM_TIMEOUT_MS
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_TIMEOUT_MS
}

export function llmConfigured() {
  return Boolean(process.env.LLM_API_KEY)
}

/**
 * Sends one chat completion. Returns the assistant's text content or
 * throws a classified VibePickError. Transient failures get at most
 * one retry: network/5xx/timeout retry once, and a 429 retries once
 * only when Retry-After is a short per-minute reset (never a long
 * daily/quota lockout). Auth errors fail immediately and log the
 * configuration problem.
 */
export async function llmChat(messages, options = {}) {
  const apiKey = process.env.LLM_API_KEY
  if (!apiKey) {
    logConfigError('LLM_API_KEY is not configured.')
    throw new VibePickError('llm_auth', 'LLM_API_KEY is not configured')
  }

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

  const timeoutMs = configuredTimeout(options)
  const deadline = Date.now() + Math.max(RETRY_BUDGET_MS, timeoutMs)
  let attempt = 0

  for (;;) {
    attempt += 1
    const remaining = deadline - Date.now()
    const attemptTimeout = attempt === 1
      ? timeoutMs
      : Math.max(100, Math.min(timeoutMs, remaining))

    let response
    try {
      response = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(attemptTimeout),
      })
    } catch (error) {
      if (isTimeoutError(error)) {
        if (attempt === 1 && deadline - Date.now() > 1000) continue
        throw new VibePickError('llm_timeout', `LLM request timed out (${attemptTimeout}ms)`, { retryable: true })
      }
      if (attempt === 1) {
        await sleep(RETRY_DELAY_MS)
        continue
      }
      throw new VibePickError(
        'llm_unavailable',
        `LLM request failed: ${error?.message || String(error)}`,
        { retryable: true },
      )
    }

    if (response.status === 429) {
      const waitMs = retryAfterMs(response.headers.get('retry-after'))
      // At most one retry, and only for a short rate-limit window.
      if (attempt === 1 && waitMs !== null && waitMs <= MAX_429_WAIT_MS) {
        await sleep(waitMs)
        continue
      }
      throw new VibePickError('llm_rate_limit', 'LLM rate limit exceeded (429)', {
        status: 429,
        retryable: true,
      })
    }

    if (response.status === 401 || response.status === 403) {
      logConfigError(`provider rejected the API key (${response.status}). Check LLM_API_KEY and LLM_BASE_URL.`)
      throw new VibePickError('llm_auth', `LLM authentication failed (${response.status})`, {
        status: response.status,
      })
    }

    if (response.status >= 500) {
      if (attempt === 1) {
        await sleep(RETRY_DELAY_MS)
        continue
      }
      throw new VibePickError('llm_unavailable', `LLM provider unavailable (${response.status})`, {
        status: response.status,
        retryable: true,
      })
    }

    if (!response.ok) {
      // 400/404/422 etc.: the provider rejected the request itself.
      // Retrying the same payload would only waste quota.
      throw new VibePickError('llm_invalid_response', `LLM provider rejected the request (${response.status})`, {
        status: response.status,
      })
    }

    let data
    try {
      data = await response.json()
    } catch {
      throw new VibePickError('llm_invalid_response', 'LLM provider returned an invalid response body')
    }
    const text = String(data?.choices?.[0]?.message?.content || '').trim()
    if (!text) throw new VibePickError('llm_invalid_response', 'LLM returned an empty response')
    return text
  }
}
