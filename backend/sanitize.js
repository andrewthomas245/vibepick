/* =====================================================================
   VibePick input sanitizing — the custom mood box feeds LLM prompts.

   The frontend already caps input at 80 chars, but the backend treats
   every request as hostile: strip invisible/bidi characters (classic
   injection obfuscation), collapse whitespace, enforce a hard length
   cap. This is hygiene, NOT the main defense — prompts additionally
   delimit the text as untrusted data and outputs are validated against
   closed vocabularies.
   ===================================================================== */

/** Control chars, zero-width, bidi overrides, and lookalikes. */
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g

/** The frontend input allows 80; backend cap gives headroom. */
const MAX_CUSTOM_MOOD = 100

export function sanitizeCustomMood(raw) {
  let text = String(raw || '')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (text.length > MAX_CUSTOM_MOOD) text = text.slice(0, MAX_CUSTOM_MOOD).trim()
  return text
}
