/* =====================================================================
   VibePick discovery engine — podcasts via the iTunes Search API
   (phase 2, chunk 3)

   iTunes' podcast half is genuinely browsable by mood: genre-term
   searches return real, healthy pools ("sleep" → Get Sleepy, "science"
   → StarTalk, "true crime" → Crime Junkie). The music half of the same
   API is not — see music.js for why that uses Last.fm instead.

   Architecture unchanged: interpreted intent steers, a deterministic
   scorer judges, rank 1 first. The search term IS the funnel here —
   podcasts have no genre-id taxonomy — so the term lists below were
   probed against live data before being trusted, same as the book
   shelves. Episode count is the closest thing to a popularity signal,
   so it scores (a 500-episode show is a real show) but never gates
   beyond a "real show" floor of 10 episodes.
   ===================================================================== */

import { interpretMood } from './interpret.js'
import { sanitizeCustomMood } from './sanitize.js'
import { PALETTES } from './engine.js'
import { weatherProfile } from './weather.js'

const ITUNES_BASE = 'https://itunes.apple.com/search'
const POOL_LIMIT = 50
const MIN_EPISODES = 10        // a real show, not a one-off upload
const SEARCH_TTL = 10 * 60 * 1000

/** Hand-verified mood → podcast search terms (probed live). */
const PODCAST_TERMS = {
  tired: ['sleep', 'meditation', 'calm'],
  happy: ['comedy interviews', 'comedy'],
  down: ['self help', 'mental health'],
  curious: ['science', 'history', 'philosophy'],
  energetic: ['true crime', 'motivation'],
  romantic: ['relationships'],
}

/** Interpreted genre → search term. Unmapped names use the keywords. */
const PODCAST_TERM_BY_GENRE = {
  'Romance': 'relationships', 'Comedy': 'comedy interviews',
  'Thriller': 'true crime', 'Mystery': 'true crime',
  'Science Fiction': 'science', 'History': 'history',
  'Documentary': 'history', 'War': 'history',
}

// Low-effort moods shouldn't be handed explicit shows (mirrors the
// movie/TV language rule).
const CLEAN_ONLY_MOODS = new Set(['tired', 'happy', 'down', 'romantic'])

/* ---------------------------------------------------------------- helpers */

const searchCache = new Map()

async function itunesPodcastSearch(term) {
  const cacheKey = term.trim().toLowerCase()
  const cached = searchCache.get(cacheKey)
  if (cached && Date.now() - cached.at < SEARCH_TTL) return cached.docs

  const url = new URL(ITUNES_BASE)
  url.searchParams.set('term', term)
  url.searchParams.set('media', 'podcast')
  url.searchParams.set('entity', 'podcast')
  url.searchParams.set('country', 'US')
  url.searchParams.set('limit', String(POOL_LIMIT))
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error(`iTunes ${response.status}`)
  const data = await response.json()
  const docs = Array.isArray(data.results) ? data.results : []
  searchCache.set(cacheKey, { at: Date.now(), docs })
  return docs
}

/** A doc is usable when it's a real show we can render as a card. */
function isUsable(doc, cleanOnly) {
  return String(doc.trackName || '') &&
    String(doc.artistName || '') &&
    Number(doc.trackCount || 0) >= MIN_EPISODES &&
    (doc.artworkUrl600 || doc.artworkUrl100) &&
    (!cleanOnly || doc.contentAdvisoryRating !== 'Explicit')
}

const tokensOf = (text) => String(text).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/** The term's tokens matched against a show's genre names. */
function genreMatchScore(doc, term) {
  const want = tokensOf(term)
  if (!want.length) return 0
  const have = (doc.genres || []).map((genre) => String(typeof genre === 'object' ? (genre && genre.name) || '' : genre)).join(' ').toLowerCase()
  const haveTokens = tokensOf(have)
  return want.some((token) => haveTokens.includes(token)) ? 1 : 0
}

/* --------------------------------------------------------------- discovery */

export async function discoverPodcasts(options) {
  const { mood, customMood, weather, exclude } = options
  const weatherGenres = weatherProfile(weather).podcastGenres
  let moodKey = ['tired', 'happy', 'down', 'curious', 'energetic', 'romantic'].includes(mood) ? mood : 'custom'
  let interpretation = null
  let gateTerms = null

  if (moodKey === 'custom') {
    const phrase = sanitizeCustomMood(customMood)
    if (!phrase) return { picks: [], moodKey, interpretation: null }
    interpretation = await interpretMood(phrase)
    if (interpretation) {
      moodKey = interpretation.baseMood
      const genreTerm = PODCAST_TERM_BY_GENRE[interpretation.genres[0]]
      // Keywords ARE podcast search terms ("breakup" works here in a way
      // it never did for books) — the inverted funnel is the happy path.
      gateTerms = genreTerm
        ? [genreTerm]
        : interpretation.keywords.slice(0, 2).length
          ? interpretation.keywords.slice(0, 2)
          : PODCAST_TERMS[moodKey]
    } else {
      // No LLM: mine the phrase's own words as terms.
      gateTerms = phrase.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 4).slice(0, 2)
    }
  } else {
    gateTerms = PODCAST_TERMS[moodKey]
  }

  if (!gateTerms || !gateTerms.length) gateTerms = PODCAST_TERMS[moodKey] || ['interviews']
  const cleanOnly = CLEAN_ONLY_MOODS.has(moodKey)

  // The draw mechanic: shuffle the term list so consecutive draws pull
  // from different shelves, plus per-draw scorer jitter.
  const shuffled = [...gateTerms].sort(() => Math.random() - 0.5).slice(0, 3)

  let candidates = []
  const seenIds = new Set()
  const seenArtists = new Set()
  for (const term of shuffled) {
    try {
      const docs = await itunesPodcastSearch(term)
      for (const doc of docs) {
        if (!isUsable(doc, cleanOnly)) continue
        const id = `itunes-podcast-${doc.collectionId}`
        const artistKey = String(doc.artistId || doc.artistName || '').trim()
        if (seenIds.has(id) || seenArtists.has(artistKey)) continue
        seenIds.add(id)
        seenArtists.add(artistKey)
        candidates.push({ doc, term })
      }
      if (candidates.length >= 12) break
    } catch { /* best-effort shelf */ }
  }

  if (!candidates.length) return { picks: [], moodKey, interpretation }

  const excluded = new Set(exclude || [])
  const primaryTerm = shuffled[0]

  const scored = candidates
    .map(({ doc, term }) => {
      const episodes = Number(doc.trackCount) || 0
      const weatherBonus = weatherGenres.some((genre) => genreMatchScore(doc, genre)) ? 1 : 0
      const score =
        (term === primaryTerm ? 3 : 1) * genreMatchScore(doc, term) +
        weatherBonus +
        Math.log10(Math.max(10, episodes)) * 0.4 +
        Math.random() * 0.5
      return { doc, score }
    })
    .sort((a, b) => b.score - a.score)

  const picks = []
  for (const { doc, score } of scored) {
    const id = `itunes-podcast-${doc.collectionId}`
    if (excluded.has(id)) continue
    const year = Number(String(doc.releaseDate || '').slice(0, 4)) || null
    const artwork = doc.artworkUrl600 ||
      String(doc.artworkUrl100).replace(/\/\d+x\d+bb/, '/600x600bb')
    picks.push({
      id,
      title: String(doc.trackName),
      medium: 'podcast',
      year,
      meta: `${Number(doc.trackCount) || 0} episodes`,
      rating: 0,          // iTunes exposes none; the UI hides the chip
      why: '',            // filled by the card-copy generator
      blurb: '',          // iTunes search has no description; the LLM
                           // describes the feeling, template stays honest
      image: artwork,
      vibes: [moodKey],
      emoji: '🎧',
      p1: (PALETTES[moodKey] || PALETTES.custom)[0],
      p2: (PALETTES[moodKey] || PALETTES.custom)[1],
      _score: score,      // for surprise's cross-source ranking; the route strips it
    })
    if (picks.length >= 5) break
  }

  return { picks, moodKey, interpretation }
}
