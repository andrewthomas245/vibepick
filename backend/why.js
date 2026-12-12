/* =====================================================================
   VibePick why-generator — the one-line vibe justification per pick.

   Preferred source: an LLM (OpenAI-compatible chat completions), one
   batched call per discovery, cached per item+mood+phrase. Without a
   key (or on any failure) it falls back to honest templates built from
   real genre/rating data, so the engine always returns complete picks.
   ===================================================================== */

import { llmChat, llmConfigured } from './llm.js'

const whyCache = new Map()

function moodLabel(mood) {
  const labels = {
    tired: 'a tired', happy: 'a happy', down: 'a quieter', curious: 'a curious',
    energetic: 'an energetic', romantic: 'a romantic', custom: 'your',
  }
  return labels[mood] || 'your'
}

const TEMPLATE = (pick, label) => {
  const genre = String(pick.meta || '').split(' · ')[0] || ''
  const rating = pick.rating ? `${pick.rating.toFixed(1)} crowd rating` : ''
  if (genre && rating) return `matches ${label} evening · ${genre.toLowerCase()}, ${rating}`
  if (genre) return `matches ${label} evening · ${genre.toLowerCase()}`
  return `picked for ${label} evening`
}

/**
 * Fills pick.why for every pick (mutates in place).
 * `mood` may be a preset or an interpreted base mood; `customMood` is the
 * user's free text (empty for presets) and feeds both cache key and prompt.
 */
export async function generateWhyLines(picks, mood, customMood) {
  if (!picks.length) return picks

  const label = moodLabel(mood)
  const phrase = String(customMood || '').toLowerCase()
  const cacheKeyFor = (pick) => `${pick.id}:${mood}:${phrase}`
  const missing = picks.filter((pick) => !pick.why)
  if (!missing.length) return picks

  // Serve whatever is cached first; collect what still needs generating.
  const needs = []
  missing.forEach((pick) => {
    const key = cacheKeyFor(pick)
    if (whyCache.has(key)) pick.why = whyCache.get(key)
    else needs.push(pick)
  })
  if (!needs.length) return picks

  const llmFilled = await tryLlm(needs, mood, customMood, label)
  if (!llmFilled) {
    needs.forEach((pick) => { pick.why = TEMPLATE(pick, label) })
  }
  needs.forEach((pick) => { if (pick.why) whyCache.set(cacheKeyFor(pick), pick.why) })
  return picks
}

async function tryLlm(picks, mood, customMood, label) {
  if (!llmConfigured()) return false

  const catalog = picks.map((pick, index) => (
    `${index + 1}. ${pick.title} (${pick.year || ''}, ${pick.medium}, genres: ${pick.meta || 'n/a'}, rating: ${pick.rating || 'n/a'})\n` +
    `   Overview: ${String(pick.blurb || '').slice(0, 220)}`
  )).join('\n')

  const moodText = mood === 'custom' ? (customMood || 'their own words') : mood

  const prompt =
    `A user described their evening as "${moodText}" and asked VibePick for things to watch. ` +
    `Below are the titles we picked. For EACH title, write ONE short why-line in VibePick's voice: ` +
    `lowercase, warm, specific, max 12 words, no quotes, no emoji — like "a warm marmalade hug of a movie" ` +
    `or "two hours of beautifully engineered adrenaline".\n\n${catalog}\n\n` +
    `Return ONLY a JSON array of ${picks.length} strings, index-matched to the titles above.`

  const raw = await llmChat([{ role: 'user', content: prompt }], { temperature: 0.8, maxTokens: 300 })
  if (!raw) return false

  try {
    const match = raw.match(/\[[\s\S]*\]/)
    if (!match) return false
    const lines = JSON.parse(match[0])
    if (!Array.isArray(lines)) return false
    let filled = 0
    picks.forEach((pick, index) => {
      const line = typeof lines[index] === 'string' ? lines[index].trim() : ''
      if (line && line.length <= 90) { pick.why = line; filled += 1 }
    })
    return filled > 0
  } catch {
    return false
  }
}
