/* =====================================================================
   VibePick mood interpreter — free text -> structured search intent.

   "oh no my boyfriend broke up, i need a cheer up item"
     -> { baseMood: 'down', genres: ['Comedy', 'Romance'],
          avoid: ['Drama'], keywords: ['breakup', 'fresh start'] }

   One LLM call per unique phrase (cached), JSON out of a closed
   vocabulary so parsing is deterministic. Returns null whenever the
   LLM is unavailable so the engine can fall back to keyword mining.
   ===================================================================== */

import { llmChat, llmConfigured } from './llm.js'

const BASE_MOODS = new Set(['tired', 'happy', 'down', 'curious', 'energetic', 'romantic'])

/** Movie-vocabulary genre names — the TV ids are translated in engine.js. */
const GENRE_VOCAB = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary',
  'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery',
  'Romance', 'Science Fiction', 'Thriller', 'War', 'Western',
]

const cache = new Map()

/**
 * Interprets a free-text mood into a structured intent.
 * @returns {Promise<{baseMood: string, genres: string[], avoid: string[],
 *                     keywords: string[], tone: string[]} | null>}
 */
export async function interpretMood(phrase) {
  const text = String(phrase || '').trim()
  if (!text) return null
  const key = text.toLowerCase()
  if (cache.has(key)) return cache.get(key)

  const intent = await callLlm(text)
  cache.set(key, intent)
  return intent
}

async function callLlm(text) {
  if (!llmConfigured()) return null

  const prompt =
    'You translate a user\'s free-text mood into search parameters for a movie/TV recommendation engine.\n' +
    `User mood: "${text}"\n\n` +
    'Return ONLY a JSON object, no other text, with exactly these keys:\n' +
    '{\n' +
    '  "base_mood": one of tired, happy, down, curious, energetic, romantic,\n' +
    `  "genres": 1-3 genre names ordered by relevance, each from: ${GENRE_VOCAB.join(', ')},\n` +
    '  "avoid": 0-2 genre names from the same list that would be a BAD fit,\n' +
    '  "keywords": 0-3 short search phrases (1-2 words each) for keyword search,\n' +
    '  "tone": 1-3 words describing the emotional need\n' +
    '}\n\n' +
    'Rules: interpret the emotional need, not the literal words — ' +
    '"cheer me up after a breakup" means feel-good genres and NO tragedies; ' +
    '"question reality" means mind-bending genres. ' +
    'Keywords should be concrete themes a search engine can match ' +
    '(e.g. "breakup", "reality", "lighthouse").'

  const raw = await llmChat([{ role: 'user', content: prompt }], { temperature: 0.3, maxTokens: 300 })
  if (!raw) return null

  try {
    const match = raw.match(/\{[\s\S]*\}/)
    if (!match) return null
    const data = JSON.parse(match[0])

    const baseMood = BASE_MOODS.has(data.base_mood) ? data.base_mood : null
    if (!baseMood) return null

    const cleanList = (value) => (Array.isArray(value) ? value : [])
      .filter((entry) => typeof entry === 'string')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .slice(0, 3)

    const genres = cleanList(data.genres).filter((name) => GENRE_VOCAB.includes(name))
    const avoid = cleanList(data.avoid).filter((name) => GENRE_VOCAB.includes(name))
    const keywords = cleanList(data.keywords).map((entry) => entry.toLowerCase()).slice(0, 3)
    const tone = cleanList(data.tone)
    if (!genres.length) return null

    return { baseMood, genres, avoid, keywords, tone }
  } catch {
    return null
  }
}
