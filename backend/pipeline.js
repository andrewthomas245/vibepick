/* =====================================================================
   VibePick — nomination-first discovery pipeline.

   Every category follows the same flow:
     1. interpret free text (custom requests only) into strict constraints
     2. LLM nominates a ranked, oversized shortlist (rank 1 = top pick)
     3. each nomination is VERIFIED against the live catalogue; anything
        unverified (or violating an exclusion) is thrown out
     4. verified nominees move up in their original order; the first five
        are returned. If fewer than five verify, one more nomination round
        is requested while avoiding everything already tried.
   ===================================================================== */

import { nominate } from './nominate.js'
import { looksLikeDistress } from './interpret.js'
import { sanitizeCustomMood } from './sanitize.js'
import { weatherProfile } from './weather.js'
import { nameKey } from './text.js'
import { errorInfo, normalizeError } from './errors.js'
import { diversityMeta, selectDiverse } from './diversity.js'

const PRESET_MOODS = new Set(['tired', 'happy', 'down', 'curious', 'energetic', 'romantic'])
const LLM_OUTAGE_CODES = new Set(['llm_unavailable', 'llm_rate_limit', 'llm_timeout', 'llm_auth'])

function emptyVerification() {
  return {
    llmCalls: 0,
    rounds: 0,
    nominated: 0,
    verified: 0,
    rejected: 0,
    survivalRate: 0,
  }
}

function recordFailure(verification, error) {
  if (error.code.startsWith('llm_')) verification.llmUnavailable = LLM_OUTAGE_CODES.has(error.code)
  if (error.code === 'catalog_unavailable') verification.catalogUnavailable = true
  verification.errorCode = error.code
}

export const PALETTES = {
  tired: ['#6a8fbf', '#14202e'],
  happy: ['#c98a3f', '#2b1e10'],
  down: ['#8a6a7a', '#241a22'],
  curious: ['#5a4a8f', '#171229'],
  energetic: ['#d95a23', '#2b160c'],
  romantic: ['#a84a6a', '#2a1020'],
  custom: ['#7a6a4f', '#211c12'],
}

const EMOJI = {
  movie: '🎬', tv: '📺', book: '📖', album: '💿', song: '🎵', podcast: '🎧',
}

const CALM_AVOID = ['Horror', 'Thriller', 'Crime', 'War', 'Action', 'Mystery']

/** id -> "title -- creator" memo so exclude lists can name what to avoid. */
export const idMemo = new Map()

function fallbackInterpretation(phrase) {
  const calm = looksLikeDistress(phrase)
  return {
    baseMood: 'curious', genres: [], avoid: calm ? [...CALM_AVOID] : [], keywords: [], tone: [],
    calm, artist: '', person: '', personRole: '', title: '', similarTo: '',
    excludeTitles: [], decade: null, language: '', country: '',
  }
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = next
      next += 1
      if (index >= items.length) return
      results[index] = await fn(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

export async function runDiscovery({
  medium,
  format = '',
  options,
  verify,
  count = 8,
  maxPerMedium = null,
}) {
  const { mood, customMood, weather, exclude } = options || {}
  const presetMoodKey = PRESET_MOODS.has(mood) ? mood : null
  const phrase = sanitizeCustomMood(customMood)
  if (!presetMoodKey && !phrase) {
    return {
      picks: [],
      moodKey: 'custom',
      interpretation: null,
      verification: emptyVerification(),
      error: errorInfo('invalid_request'),
    }
  }

  // Custom interpretation rides along inside the first nomination call
  // (one LLM round-trip per discovery); the fallback only guards against
  // a malformed interpretation block.
  let interpretation = null
  let moodKey = presetMoodKey || 'custom'

  const excluded = new Set(exclude || [])
  const avoidTitles = (exclude || []).map((id) => idMemo.get(id)).filter(Boolean)
  const attempted = []
  const seenNomKeys = new Set()
  const seenIds = new Set()
  const verified = []
  const verification = emptyVerification()
  const weatherInfo = weatherProfile(weather)
  const weatherPhrase = weatherInfo.phrase || ''

  // Verified pool in original rank order, with explicit title preference and
  // Surprise Me's per-medium cap applied. Diversity selection runs on this
  // pool after verification; it never triggers an extra LLM call or fails a
  // discovery (strict guardrails relax in rank order when the pool is small).
  const eligiblePool = () => {
    let pool = verified
    if (!presetMoodKey && interpretation?.title) {
      const matches = verified.filter((pick) => pick._titleMatch)
      if (matches.length >= 5) pool = matches
    }
    if (!maxPerMedium) return pool
    const perMedium = new Map()
    return pool.filter((pick) => {
      if (!pick.medium) return true
      const countFor = perMedium.get(pick.medium) || 0
      if (countFor >= maxPerMedium) return false
      perMedium.set(pick.medium, countFor + 1)
      return true
    })
  }

  let rounds = 0
  let failure = null
  while (eligiblePool().length < 5 && rounds < 2) {
    rounds += 1
    const needed = 5 - eligiblePool().length
    // The first call asks for the full buffer; a second call only needs
    // enough fresh spares to cover what is still missing.
    const roundCount = rounds === 1 ? count : Math.max(6, Math.min(count, needed + 3))
    const avoidList = [...new Set([...avoidTitles, ...attempted])]
    verification.llmCalls += 1
    verification.rounds = rounds

    let nomination
    try {
      nomination = await nominate({
        medium,
        format,
        options: { ...options, weatherPhrase },
        interpretation,
        presetMoodKey,
        count: roundCount,
        avoidTitles: avoidList,
        freshRound: rounds > 1,
      })
    } catch (error) {
      failure = normalizeError(error)
      recordFailure(verification, failure)
      if (!presetMoodKey && !interpretation) interpretation = fallbackInterpretation(phrase)
      // An LLM failure stops processing immediately — no second round
      // is attempted against an unavailable or rate-limited provider.
      break
    }

    if (!nomination || !nomination.nominations.length) {
      failure = errorInfo('llm_invalid_response')
      recordFailure(verification, failure)
      if (!presetMoodKey && !interpretation) interpretation = fallbackInterpretation(phrase)
      break
    }
    if (!presetMoodKey && !interpretation) {
      interpretation = nomination.interpretation || fallbackInterpretation(phrase)
    }
    if (!presetMoodKey) {
      moodKey = interpretation?.baseMood || nomination.baseMood || moodKey
    }
    const fresh = nomination.nominations.filter((entry) => {
      const key = `${entry.medium}|${nameKey(entry.title)}|${nameKey(entry.creator)}`
      if (seenNomKeys.has(key)) return false
      seenNomKeys.add(key)
      return true
    })
    if (!fresh.length) break
    verification.nominated += fresh.length

    const ctx = {
      interpretation,
      moodKey,
      excluded,
      medium,
      format: format || (medium === 'song' || medium === 'album' ? medium : ''),
      options,
      today: new Date().toISOString().slice(0, 10),
    }
    let roundError = null
    const results = await mapLimit(fresh, 5, async (entry) => {
      if (roundError) return null
      try {
        const pick = await verify(entry, ctx)
        return pick ? { entry, pick } : null
      } catch (error) {
        if (!roundError) roundError = normalizeError(error)
        return null
      }
    })
    if (roundError) {
      failure = roundError
      recordFailure(verification, failure)
      break
    }

    for (let index = 0; index < fresh.length; index += 1) {
      const entry = fresh[index]
      const label = entry.creator ? `${entry.creator} — ${entry.title}` : entry.title
      attempted.push(label)
      const result = results[index]
      if (result?.pick) verification.verified += 1
      else verification.rejected += 1
      if (!result || !result.pick) continue
      const pick = result.pick
      if (excluded.has(pick.id) || seenIds.has(pick.id)) continue
      seenIds.add(pick.id)
      pick._diversity = diversityMeta(entry, pick)
      verified.push(pick)
      idMemo.set(pick.id, pick.artist ? `${pick.title} -- ${pick.artist}` : label)
    }
  }
  verification.survivalRate = verification.nominated
    ? Math.round((verification.verified / verification.nominated) * 1000) / 10
    : 0

  if (!presetMoodKey && !interpretation) interpretation = fallbackInterpretation(phrase)
  const eligible = eligiblePool()
  const selected = selectDiverse(eligible, interpretation)
  if (selected.length < 5) {
    const error = failure || errorInfo('insufficient_verified')
    if (!failure) recordFailure(verification, error)
    return { picks: [], moodKey, interpretation, verification, error }
  }

  const picks = selected.slice(0, 5).map((pick) => {
    const { _titleMatch, _genres, _franchise, _creator, _diversity, ...rest } = pick
    return {
      ...rest,
      vibes: [moodKey],
      emoji: EMOJI[rest.medium] || '✨',
      p1: (PALETTES[moodKey] || PALETTES.custom)[0],
      p2: (PALETTES[moodKey] || PALETTES.custom)[1],
    }
  })
  if (idMemo.size > 5000) idMemo.clear()
  return { picks, moodKey, interpretation, verification }
}
