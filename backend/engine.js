/* =====================================================================
   VibePick discovery engine — movies + TV via TMDB (phase 2, chunk 1+)

   Mood -> genre translation (preset maps, or LLM interpretation for
   free-text moods), candidate fetch, server-side scoring. Rank 1 is
   the best mood match and stays the top pick (never random).
   ===================================================================== */

import { interpretMood } from './interpret.js'
import { sanitizeCustomMood } from './sanitize.js'
import { weatherProfile } from './weather.js'

const TMDB_BASE = 'https://api.themoviedb.org/3'
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500'

/** Accepts either the v3 API key or the v4 read access token. */
function tmdbAuth() {
  const key = process.env.TMDB_API_KEY
  if (!key) return null
  if (key.startsWith('eyJ')) return { headers: { Authorization: `Bearer ${key}` } }
  return { apiKey: key }
}

async function tmdbGet(path, params) {
  const auth = tmdbAuth()
  if (!auth) throw new Error('TMDB_API_KEY is not configured')
  const url = new URL(`${TMDB_BASE}${path}`)
  Object.entries(params || {}).forEach(([name, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(name, String(value))
  })
  if (auth.apiKey) url.searchParams.set('api_key', auth.apiKey)
  const response = await fetch(url, { headers: { accept: 'application/json', ...auth.headers } })
  if (!response.ok) throw new Error(`TMDB ${response.status}`)
  return response.json()
}

/* ------------------------------------------------------------- mood maps */

const MOOD_LABELS = {
  tired: 'a tired',
  happy: 'a happy',
  down: 'a gentle lift for a low',
  curious: 'a curious',
  energetic: 'an energetic',
  romantic: 'a romantic',
  custom: 'your',
}

// TMDB genre ids (movie and TV sets overlap but differ slightly).
const MOVIE_GENRES = {
  tired: [16, 10751, 35],      // Animation, Family, Comedy
  happy: [35, 12, 10402],      // Comedy, Adventure, Music
  down: [35, 18, 14],          // Comedy, Drama, Fantasy (gentle lift)
  curious: [9648, 878, 99],    // Mystery, Sci-Fi, Documentary
  energetic: [28, 12, 53],     // Action, Adventure, Thriller
  romantic: [10749, 14],       // Romance, Fantasy
}

const TV_GENRES = {
  tired: [16, 35, 10751],      // Animation, Comedy, Family
  happy: [35, 16, 10764],      // Comedy, Animation, Reality
  down: [35, 10766, 18],      // Comedy, Soap, Drama (gentle lift)
  curious: [9648, 10765, 99],  // Mystery, Sci-Fi & Fantasy, Documentary
  energetic: [10759, 10765, 10768], // Action & Adventure, Sci-Fi & Fantasy, War & Politics
  romantic: [18, 10766],      // Drama, Soap (TV has no Romance genre — 10749 is movie-only)
}

// Low-effort moods stick to English-language picks (no subtitles to read
// while winding down); curious/energetic roam the whole world.
const ENGLISH_ONLY_MOODS = new Set(['tired', 'happy', 'down', 'romantic'])

const GENRE_NAMES_MOVIE = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History',
  27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi',
  10770: 'TV movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
}

const GENRE_NAMES_TV = {
  10759: 'Action & Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 10762: 'Kids', 9648: 'Mystery',
  10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap',
  10767: 'Talk', 10768: 'War & Politics', 37: 'Western',
}

const PALETTES = {
  tired: ['#6a8fbf', '#14202e'],
  happy: ['#c98a3f', '#2b1e10'],
  down: ['#8a6a7a', '#241a22'],
  curious: ['#5a4a8f', '#171229'],
  energetic: ['#d95a23', '#2b160c'],
  romantic: ['#a84a6a', '#2a1020'],
  custom: ['#7a6a4f', '#211c12'],
}

export { PALETTES }

/* Genre names (the interpreter's movie vocabulary) -> TMDB ids.
   The TV catalog splits some genres differently, hence its own table:
   Science Fiction/Fantasy merge into 10765, Action into 10759, etc. */
const MOVIE_GENRE_BY_NAME = {
  'Action': 28, 'Adventure': 12, 'Animation': 16, 'Comedy': 35, 'Crime': 80,
  'Documentary': 99, 'Drama': 18, 'Family': 10751, 'Fantasy': 14, 'History': 36,
  'Horror': 27, 'Music': 10402, 'Mystery': 9648, 'Romance': 10749,
  'Science Fiction': 878, 'Thriller': 53, 'War': 10752, 'Western': 37,
}

const TV_GENRE_BY_NAME = {
  // TMDB's TV catalog has no Romance/History/Music/Thriller genres —
  // leaving those unmappable triggers the keyword-gated funnel instead.
  'Action': 10759, 'Adventure': 10759, 'Animation': 16, 'Comedy': 35, 'Crime': 80,
  'Documentary': 99, 'Drama': 18, 'Family': 10751, 'Fantasy': 10765, 'Mystery': 9648,
  'Science Fiction': 10765, 'War': 10768, 'Western': 37,
}

function resolveGenreIds(type, names) {
  const table = type === 'tv' ? TV_GENRE_BY_NAME : MOVIE_GENRE_BY_NAME
  const ids = []
  for (const name of names || []) {
    const id = table[name]
    if (id !== undefined && !ids.includes(id)) ids.push(id)
  }
  return ids
}

/* --------------------------------------------------------- discovery flow */

const MAX_PAGE = 4

/** Candidates we can actually show: titled and carrying artwork. */
function countUsable(candidates) {
  return candidates.filter((doc) =>
    String(doc.title || doc.name || '') && (doc.poster_path || doc.backdrop_path)
  ).length
}

/** Resolves search phrases ("breakup", "reality") to TMDB keyword ids. */
async function resolveKeywords(queries) {
  const hits = await Promise.all(queries.slice(0, 8).map(async (query) => {
    try {
      const data = await tmdbGet('/search/keyword', { query })
      const hit = Array.isArray(data.results) ? data.results[0] : null
      return hit ? hit.id : null
    } catch { return null /* keyword search is best-effort */ }
  }))
  const ids = []
  for (const id of hits) if (id !== null && !ids.includes(id)) ids.push(id)
  return ids
}

/** Mines TMDB keyword ids from a custom phrase, one word at a time. */
async function findKeywords(phrase) {
  const words = phrase.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4)
  return resolveKeywords([...words.slice(0, 5), phrase.toLowerCase()])
}

export async function discoverMoviesTv(intent, options) {
  const { mood, customMood, weather, exclude } = options
  const type = intent === 'tv' ? 'tv' : 'movie'
  // Weather is a nudge: its genres add at most +1, never the ×3 mood gate.
  const weatherGenres = resolveGenreIds(type, weatherProfile(weather).genres)
  let moodKey = MOOD_LABELS[mood] ? mood : 'custom'
  let moodGenres = null   // set per branch; scoring needs it

  const today = new Date().toISOString().slice(0, 10)
  const discoverParams = (extra) => {
    const params = {
      // TV needs a higher bar than movies: the catalog is thinner, and
      // at 50 votes it's full of regional telenovelas with rating bases
      // too small to mean anything.
      'vote_count.gte': type === 'tv' ? 200 : 50,
      sort_by: 'popularity.desc',
      include_adult: 'false',
      page: 1 + Math.floor(Math.random() * MAX_PAGE),
      ...extra,
    }
    if (type === 'movie') params['primary_release_date.lte'] = today
    else params['first_air_date.lte'] = today
    if (ENGLISH_ONLY_MOODS.has(moodKey)) params.with_original_language = 'en'
    return params
  }

  let candidates = []
  const keywordHits = new Set()
  let usedInterpretation = null
  if (moodKey === 'custom') {
    // Untrusted free text: sanitize again in depth (the route already did).
    const phrase = sanitizeCustomMood(customMood)
    if (!phrase) return { picks: [], moodKey }

    // Free text goes through the LLM interpreter first:
    // "question reality" -> curious + Sci-Fi/Mystery + reality keywords.
    const interpretation = await interpretMood(phrase)
    if (interpretation) {
      usedInterpretation = interpretation
      moodKey = interpretation.baseMood
      // Resolve primary and supporting separately: some genre names have
      // no equivalent in the target catalog (Romance exists only in
      // TMDB's movie genres, not TV). An unmappable primary flips the
      // funnel: keywords become the gate, supporting genres the bonus.
      const primaryIds = resolveGenreIds(type, interpretation.genres.slice(0, 1))
      moodGenres = [...primaryIds, ...resolveGenreIds(type, interpretation.genres.slice(1))]
      if (!moodGenres.length) moodGenres = (type === 'tv' ? TV_GENRES : MOVIE_GENRES)[moodKey] || []
      const avoid = resolveGenreIds(type, interpretation.avoid)
      const avoidParam = avoid.length ? avoid.join(',') : undefined

      const [strictData, kwIds] = await Promise.all([
        primaryIds.length
          ? tmdbGet(`/discover/${type}`, discoverParams({
              with_genres: primaryIds[0],
              without_genres: avoidParam,
            }))
          : Promise.resolve(null),
        interpretation.keywords.length ? resolveKeywords(interpretation.keywords) : Promise.resolve([]),
      ])

      const byId = new Map()
      if (primaryIds.length) {
        // Genre-gated funnel: the primary genre is the gate ("question
        // love" -> Romance movies), themed keywords refine within it.
        for (const doc of (Array.isArray(strictData.results) ? strictData.results : [])) byId.set(doc.id, doc)
        if (kwIds.length) {
          const kwData = await tmdbGet(`/discover/${type}`, discoverParams({
            with_genres: primaryIds[0],
            with_keywords: kwIds.join('|'),
            without_genres: avoidParam,
          }))
          for (const doc of (Array.isArray(kwData.results) ? kwData.results : [])) {
            byId.set(doc.id, doc)
            keywordHits.add(doc.id)   // themed candidates score higher
          }
        }
        if (countUsable([...byId.values()]) < 5) {
          const orData = await tmdbGet(`/discover/${type}`, discoverParams({
            with_genres: moodGenres.join('|'),
            without_genres: avoidParam,
          }))
          for (const doc of (Array.isArray(orData.results) ? orData.results : [])) {
            if (!byId.has(doc.id)) byId.set(doc.id, doc)
          }
        }
      } else if (kwIds.length) {
        // Inverted funnel: no genre gate exists for the primary, so the
        // interpreted keywords ARE the gate. The FIRST keyword alone is
        // the strict pool — the LLM orders by relevance and single
        // well-chosen keywords map to tight, clean sections ("love" IS
        // the romance corner of TV: 38 solid shows, while OR-ing broad
        // keywords like "relationships" matches half the catalog).
        const kwData = await tmdbGet(`/discover/${type}`, discoverParams({
          with_keywords: kwIds[0],
          without_genres: avoidParam,
        }))
        for (const doc of (Array.isArray(kwData.results) ? kwData.results : [])) byId.set(doc.id, doc)
        if (countUsable([...byId.values()]) < 5) {
          const wideData = await tmdbGet(`/discover/${type}`, discoverParams({
            with_keywords: kwIds.join('|'),
            without_genres: avoidParam,
          }))
          for (const doc of (Array.isArray(wideData.results) ? wideData.results : [])) {
            if (!byId.has(doc.id)) byId.set(doc.id, doc)
          }
        }
        if (countUsable([...byId.values()]) < 5) {
          const widen = (type === 'tv' ? TV_GENRES : MOVIE_GENRES)[moodKey] || []
          if (widen.length) {
            const orData = await tmdbGet(`/discover/${type}`, discoverParams({
              with_genres: widen.join('|'),
              without_genres: avoidParam,
            }))
            for (const doc of (Array.isArray(orData.results) ? orData.results : [])) {
              if (!byId.has(doc.id)) byId.set(doc.id, doc)
            }
          }
        }
      }
      candidates = [...byId.values()]
    } else {
      // No LLM (or it failed): a custom mood becomes a plain search on
      // the phrase — exact-title hits first, then keywords mined from
      // its words ("haunted lighthouse" -> haunted | lighthouse).
      const data = await tmdbGet(`/search/${type}`, { query: phrase, include_adult: 'false' })
      candidates = Array.isArray(data.results) ? data.results.slice(0, 20) : []
      if (countUsable(candidates) < 5) {
        const keywords = await findKeywords(phrase)
        if (keywords.length) {
          const kwData = await tmdbGet(`/discover/${type}`, discoverParams({
            with_keywords: keywords.join('|'),
          }))
          // Title hits stay ahead of keyword hits (they matched harder).
          const byId = new Map()
          for (const doc of [...candidates, ...(Array.isArray(kwData.results) ? kwData.results : [])]) {
            byId.set(doc.id, doc)
          }
          candidates = [...byId.values()]
        }
      }
    }
  } else {
    moodGenres = (type === 'tv' ? TV_GENRES : MOVIE_GENRES)[moodKey]
    // TMDB's TV catalog has no Romance genre (10749 is movie-only), so
    // the romantic preset gates on the "love" keyword instead — that
    // keyword IS the romance section of TV (Bridgerton, Gilmore Girls,
    // Sex and the City...), while Drama|Soap alone is just crime
    // dramas with the occasional soap.
    const keywordGate = type === 'tv' && moodKey === 'romantic'
      ? (await resolveKeywords(['love'])).join('|')
      : undefined
    const data = await tmdbGet(`/discover/${type}`, discoverParams({
      with_genres: moodGenres.join('|'),
      with_keywords: keywordGate,
      without_genres: moodKey === 'tired' ? '27,53' : undefined,
    }))
    candidates = Array.isArray(data.results) ? data.results : []
  }

  if (!candidates.length) return { picks: [], moodKey }

  const nameOf = (doc) => String(doc.title || doc.name || '')
  const dateOf = (doc) => String(doc.release_date || doc.first_air_date || '')
  const genreNames = type === 'tv' ? GENRE_NAMES_TV : GENRE_NAMES_MOVIE
  if (!moodGenres) moodGenres = (type === 'tv' ? TV_GENRES : MOVIE_GENRES)[moodKey] || []
  const excluded = new Set(exclude || [])

  const scored = candidates
    .filter((doc) => nameOf(doc) && (doc.poster_path || doc.backdrop_path))
    .map((doc) => {
      const ids = Array.isArray(doc.genre_ids) ? doc.genre_ids : []
      const primaryMatch = ids.includes(moodGenres[0]) ? 3 : 0
      const otherMatch = ids.filter((id) => moodGenres.slice(1).includes(id)).length
      // Theme matches only refine within the mood gate — a keyword hit
      // can never outvote a primary-genre match.
      const keywordBonus = primaryMatch && keywordHits.has(doc.id) ? 1.5 : 0
      const rating = Number.isFinite(doc.vote_average) ? doc.vote_average : 0
      const votes = Number.isFinite(doc.vote_count) ? doc.vote_count : 0
      const weatherBonus = weatherGenres.some((id) => ids.includes(id)) ? 1 : 0
      const score = primaryMatch * 3 + otherMatch * 1 + keywordBonus + rating * 0.6 +
        Math.log10(Math.max(10, votes)) * 0.4 + weatherBonus + Math.random() * 0.5
      return { doc, score }
    })
    .sort((a, b) => b.score - a.score)

  const seen = new Set()
  const picks = []
  for (const { doc, score } of scored) {
    const id = `tmdb-${type}-${doc.id}`
    if (excluded.has(id) || seen.has(doc.id)) continue
    seen.add(doc.id)
    const ids = Array.isArray(doc.genre_ids) ? doc.genre_ids : []
    const genreLabel = ids.slice(0, 2).map((id) => genreNames[id]).filter(Boolean).join(' · ')
    const year = Number(dateOf(doc).slice(0, 4)) || null
    picks.push({
      id,
      title: nameOf(doc),
      medium: type,
      year,
      meta: genreLabel || (type === 'tv' ? 'TV show' : 'Movie'),
      rating: Number.isFinite(doc.vote_average) ? Math.round(doc.vote_average * 10) / 10 : 0,
      why: '',          // filled by the why-generator (LLM or template)
      blurb: String(doc.overview || ''),
      image: (doc.poster_path || doc.backdrop_path)
        ? TMDB_IMAGE_BASE + (doc.poster_path || doc.backdrop_path)
        : null,
      vibes: [moodKey],
      emoji: type === 'tv' ? '📺' : '🎬',
      p1: PALETTES[moodKey][0],
      p2: PALETTES[moodKey][1],
      tmdbId: doc.id,
      _score: score,    // for surprise's cross-source ranking; the route strips it
    })
    if (picks.length >= 5) break
  }

  // moodKey may be an interpreted base mood ("down"), which the why-
  // generator uses for its templates and prompt.
  return { picks, moodKey, interpretation: usedInterpretation }
}
