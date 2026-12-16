/* =====================================================================
   VibePick — shared backend error classification.

   Every dependency failure (LLM provider, catalogue APIs) is normalised
   into a small machine-readable code plus a safe user-facing message.
   The server only ever sends the public code/message; the frontend maps
   the code to its own exact copy. A failed discovery is an error — not
   a successful recommendation — so the client never spends daily quota
   on it.
   ===================================================================== */

export const ERROR_MESSAGES = {
  llm_unavailable: 'Our recommendation engine is temporarily unavailable.',
  llm_rate_limit: "We've reached our recommendation limit. Please try again later.",
  llm_auth: 'Something went wrong. Please try again later.',
  llm_timeout: 'Your request timed out. Please try again.',
  llm_invalid_response: "We couldn't generate recommendations this time.",
  catalog_unavailable: 'Our recommendation catalogue is temporarily unavailable. Please try again later.',
  insufficient_verified: "We couldn't generate recommendations this time.",
  invalid_request: 'Something went wrong. Please try again later.',
  server_error: 'Something went wrong. Please try again later.',
}

export class VibePickError extends Error {
  constructor(code, message, options = {}) {
    super(message || ERROR_MESSAGES[code] || ERROR_MESSAGES.server_error)
    this.name = 'VibePickError'
    this.code = ERROR_MESSAGES[code] ? code : 'server_error'
    this.service = options.service || null
    this.status = options.status ?? null
    this.retryable = Boolean(options.retryable)
  }
}

export function errorInfo(code, message) {
  const safeCode = ERROR_MESSAGES[code] ? code : 'server_error'
  return {
    code: safeCode,
    message: message || ERROR_MESSAGES[safeCode],
  }
}

/** Converts any thrown value into the public { code, message } shape. */
export function normalizeError(error) {
  if (error && typeof error === 'object' && typeof error.code === 'string' && ERROR_MESSAGES[error.code]) {
    return errorInfo(error.code)
  }
  return errorInfo('server_error')
}
