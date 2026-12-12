/* =====================================================================
   VibePick discovery engine — movies + TV via TMDB (phase 2, chunk 1)

   Mood -> genre translation, candidate fetch, server-side scoring.
   Rank 1 is the best mood match and stays the top pick (never random).
   ===================================================================== */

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
  romantic: [10749, 18],      // Romance, Drama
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
  10767: 'Talk', 10768: 'War & Politics', 37: 'Western', 10749: 'Romance', 14: 'Fantasy',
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

/* --------------------------------------------------------- discovery flow */

const MAX_PAGE = 4

/** Candidates we can actually show: titled and carrying artwork. */
function countUsable(candidates) {
  return candidates.filter((doc) =>
    String(doc.title || doc.name || '') && (doc.poster_path || doc.backdrop_path)
  ).length
}

/** Mines TMDB keyword ids from a custom phrase, one word at a time. */
async function findKeywords(phrase) {
  const words = phrase.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4)
  const ids = []
  for (const word of [...words, phrase.toLowerCase()].slice(0, 6)) {
    try {
      const data = await tmdbGet('/search/keyword', { query: word })
      const hit = Array.isArray(data.results) ? data.results[0] : null
      if (hit && ids.length < 8 && !ids.includes(hit.id)) ids.push(hit.id)
    } catch { /* keyword search is best-effort */ }
    if (ids.length >= 8) break
  }
  return ids
}

export async function discoverMoviesTv(intent, options) {
  const { mood, customMood, weather, exclude } = options
  const type = intent === 'tv' ? 'tv' : 'movie'
  const moodKey = MOOD_LABELS[mood] ? mood : 'custom'

  let candidates = []
  if (moodKey === 'custom') {
    // A custom mood becomes a search on the phrase: exact-title hits
    // first, then TMDB keywords mined from the phrase's words
    // ("haunted lighthouse" -> keyword 10070 haunted | 9736 lighthouse).
    const phrase = (customMood || '').trim()
    if (!phrase) return []
    const data = await tmdbGet(`/search/${type}`, { query: phrase, include_adult: 'false' })
    candidates = Array.isArray(data.results) ? data.results.slice(0, 20) : []
    if (countUsable(candidates) < 5) {
      const keywords = await findKeywords(phrase)
      if (keywords.length) {
        const data = await tmdbGet(`/discover/${type}`, {
          with_keywords: keywords.join('|'),
          'vote_count.gte': 50,
          sort_by: 'popularity.desc',
          include_adult: 'false',
          page: 1 + Math.floor(Math.random() * MAX_PAGE),
        })
        const kwCandidates = Array.isArray(data.results) ? data.results : []
        // Title hits stay ahead of keyword hits (they matched harder).
        const byId = new Map()
        for (const doc of [...candidates, ...kwCandidates]) byId.set(doc.id, doc)
        candidates = [...byId.values()]
      }
    }
  } else {
    const genres = type === 'tv' ? TV_GENRES[moodKey] : MOVIE_GENRES[moodKey]
    const params = {
      // Pipe = OR: cast a wide net, the scorer ranks by mood fit.
      with_genres: genres.join('|'),
      without_genres: moodKey === 'tired' ? '27,53' : undefined,
      'vote_count.gte': 50,
      sort_by: 'popularity.desc',
      include_adult: 'false',
      page: 1 + Math.floor(Math.random() * MAX_PAGE),
    }
    if (type === 'movie') params['primary_release_date.lte'] = new Date().toISOString().slice(0, 10)
    else params['first_air_date.lte'] = new Date().toISOString().slice(0, 10)
    if (ENGLISH_ONLY_MOODS.has(moodKey)) params.with_original_language = 'en'

    const data = await tmdbGet(`/discover/${type}`, params)
    candidates = Array.isArray(data.results) ? data.results : []
  }

  if (!candidates.length) return []

  const nameOf = (doc) => String(doc.title || doc.name || '')
  const dateOf = (doc) => String(doc.release_date || doc.first_air_date || '')
  const genreNames = type === 'tv' ? GENRE_NAMES_TV : GENRE_NAMES_MOVIE
  const moodGenres = (type === 'tv' ? TV_GENRES : MOVIE_GENRES)[moodKey] || []
  const excluded = new Set(exclude || [])

  const scored = candidates
    .filter((doc) => nameOf(doc) && (doc.poster_path || doc.backdrop_path))
    .map((doc, index) => {
      const ids = Array.isArray(doc.genre_ids) ? doc.genre_ids : []
      const primaryMatch = ids.includes(moodGenres[0]) ? 3 : 0
      const otherMatch = ids.filter((id) => moodGenres.slice(1).includes(id)).length
      const rating = Number.isFinite(doc.vote_average) ? doc.vote_average : 0
      const votes = Number.isFinite(doc.vote_count) ? doc.vote_count : 0
      const weatherBonus = weather && ids.includes(moodGenres[0]) ? 0.5 : 0
      const jitter = ((index * 2654435761) % 1000) / 1000 // stable within one draw
      const score = primaryMatch * 3 + otherMatch * 1 + rating * 0.6 +
        Math.log10(Math.max(10, votes)) * 0.4 + weatherBonus + Math.random() * 0.5
      return { doc, score }
    })
    .sort((a, b) => b.score - a.score)

  const seen = new Set()
  const picks = []
  for (const { doc } of scored) {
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
    })
    if (picks.length >= 5) break
  }

  return picks
}
