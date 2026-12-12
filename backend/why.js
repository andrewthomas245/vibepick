/* =====================================================================
   VibePick why-generator — the one-line vibe justification per pick.

   Preferred source: an LLM (OpenAI-compatible chat completions), one
   batched call per discovery, cached per item+mood. Without a key (or
   on any failure) it falls back to honest templates built from real
   genre/rating data, so the engine always returns five complete picks.
   ===================================================================== */

const whyCache = new Map()

const TEMPLATE = (pick, moodLabel) => {
  const genre = String(pick.meta || '').split(' · ')[0] || ''
  const rating = pick.rating ? `${pick.rating.toFixed(1)} crowd rating` : ''
  if (genre && rating) return `matches ${moodLabel} evening · ${genre.toLowerCase()}, ${rating}`
  if (genre) return `matches ${moodLabel} evening · ${genre.toLowerCase()}`
  return `picked for ${moodLabel} evening`
}

function moodLabel(mood) {
  const labels = {
    tired: 'a tired', happy: 'a happy', down: 'a quieter', curious: 'a curious',
    energetic: 'an energetic', romantic: 'a romantic', custom: 'your',
  }
  return labels[mood] || 'your'
}

/**
 * Fills pick.why for every pick. Mutates the picks in place.
 * LLM env: LLM_API_KEY, LLM_BASE_URL (default OpenAI), LLM_MODEL.
 */
export async function generateWhyLines(picks, mood, customMood) {
  if (!picks.length) return picks

  const label = moodLabel(mood)
  const missing = picks.filter((pick) => !pick.why)
  if (!missing.length) return picks

  // Serve whatever is cached first; collect what still needs generating.
  const needs = []
  missing.forEach((pick) => {
    const cacheKey = `${pick.id}:${mood}`
    if (whyCache.has(cacheKey)) pick.why = whyCache.get(cacheKey)
    else needs.push(pick)
  })
  if (!needs.length) return picks

  const llm = await tryLlm(needs, mood, customMood, label)
  needs.forEach((pick) => {
    if (!pick.why) pick.why = TEMPLATE(pick, label)
    whyCache.set(`${pick.id}:${mood}`, pick.why)
  })
  return picks
}

async function tryLlm(picks, mood, customMood, label) {
  const apiKey = process.env.LLM_API_KEY
  if (!apiKey) return false

  const base = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
  const model = process.env.LLM_MODEL || 'gpt-4o-mini'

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

  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.8,
        max_tokens: 300,
      }),
    })
    if (!response.ok) return false
    const data = await response.json()
    const text = String(data.choices?.[0]?.message?.content || '').trim()
    const match = text.match(/\[[\s\S]*\]/)
    if (!match) return false
    const lines = JSON.parse(match[0])
    if (!Array.isArray(lines)) return false
    picks.forEach((pick, index) => {
      const line = typeof lines[index] === 'string' ? lines[index].trim() : ''
      if (line && line.length <= 90) pick.why = line
    })
    return true
  } catch {
    return false
  }
}
