/* =====================================================================
   VibePick discovery — movies + TV, nomination-first via TMDB.

   The shared pipeline asks the LLM for a ranked shortlist; this module
   VERIFIES each nomination against TMDB (exact-ish title match with
   artwork, released, not excluded, matching any named person / title /
   language / country / era / calm rule) and turns verified hits into
   cards. Unverified nominations return null and the next one moves up.
   ===================================================================== */

import { runDiscovery } from './pipeline.js'
import { nameKey, nameContainsTokens, titleMatchScore } from './text.js'
import { VibePickError } from './errors.js'

const TMDB_BASE = 'https://api.themoviedb.org/3'
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500'
const CACHE_TTL = 30 * 60 * 1000

/** Accepts either the v3 API key or the v4 read access token. */
function tmdbAuth() {
  const key = process.env.TMDB_API_KEY
  if (!key) return null
  if (key.startsWith('eyJ')) return { headers: { Authorization: `Bearer ${key}` } }
  return { apiKey: key }
}

async function tmdbGet(path, params) {
  const auth = tmdbAuth()
  if (!auth) {
    console.error('[catalog] configuration error: TMDB_API_KEY is not configured.')
    throw new VibePickError('catalog_unavailable', 'TMDB_API_KEY is not configured', { service: 'tmdb' })
  }
  const url = new URL(`${TMDB_BASE}${path}`)
  Object.entries(params || {}).forEach(([name, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(name, String(value))
  })
  if (auth.apiKey) url.searchParams.set('api_key', auth.apiKey)
  let response
  try {
    response = await fetch(url, {
      headers: { accept: 'application/json', ...auth.headers },
      signal: AbortSignal.timeout(10000),
    })
  } catch (error) {
    throw new VibePickError('catalog_unavailable', `TMDB request failed: ${error?.message || String(error)}`, {
      service: 'tmdb',
    })
  }
  if (!response.ok) {
    throw new VibePickError('catalog_unavailable', `TMDB returned ${response.status}`, {
      service: 'tmdb',
      status: response.status,
    })
  }
  try {
    return await response.json()
  } catch {
    throw new VibePickError('catalog_unavailable', 'TMDB returned an invalid response', { service: 'tmdb' })
  }
}

const searchCache = new Map()
const detailCache = new Map()

async function tmdbSearch(type, query) {
  const key = `${type}:${nameKey(query)}`
  const cached = searchCache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.results
  const data = await tmdbGet(`/search/${type}`, { query, include_adult: 'false' })
  const results = Array.isArray(data.results) ? data.results : []
  if (searchCache.size > 800) searchCache.clear()
  searchCache.set(key, { at: Date.now(), results })
  return results
}

async function tmdbDetail(type, id) {
  const key = `${type}:${id}`
  const cached = detailCache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.data
  const data = await tmdbGet(`/${type}/${id}`, { append_to_response: 'credits,keywords' })
  if (detailCache.size > 800) detailCache.clear()
  detailCache.set(key, { at: Date.now(), data })
  return data
}

const MOVIE_GENRES = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History',
  27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi',
  10770: 'TV movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
}

const TV_GENRES = {
  10759: 'Action & Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 10762: 'Kids', 9648: 'Mystery',
  10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap',
  10767: 'Talk', 10768: 'War & Politics', 37: 'Western',
}

const MOVIE_GENRE_BY_NAME = {
  'Action': 28, 'Adventure': 12, 'Animation': 16, 'Comedy': 35, 'Crime': 80,
  'Documentary': 99, 'Drama': 18, 'Family': 10751, 'Fantasy': 14, 'History': 36,
  'Horror': 27, 'Music': 10402, 'Mystery': 9648, 'Romance': 10749,
  'Science Fiction': 878, 'Thriller': 53, 'War': 10752, 'Western': 37,
}

const TV_GENRE_BY_NAME = {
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

const titleOf = (doc) => String(doc.title || doc.name || '')
const dateOf = (doc) => String(doc.release_date || doc.first_air_date || '')

function pickBestMatch(results, nomination, type) {
  let best = null
  for (const doc of results) {
    if (!titleOf(doc) || !(doc.poster_path || doc.backdrop_path)) continue
    const score = titleMatchScore(titleOf(doc), nomination.title)
    if (!score) continue
    const year = Number(dateOf(doc).slice(0, 4)) || null
    const yearPenalty = nomination.year && year ? Math.min(Math.abs(nomination.year - year), 5) * 0.1 : 0
    const total = score * 10 - yearPenalty + Math.min((Number(doc.popularity) || 0) / 1000, 0.2)
    if (!best || total > best.total) best = { doc, total }
  }
  return best?.doc || null
}

function detailKeywords(detail) {
  const raw = detail?.keywords
  if (Array.isArray(raw)) return raw
  if (Array.isArray(raw?.keywords)) return raw.keywords
  if (Array.isArray(raw?.results)) return raw.results
  return []
}

export async function verifyMoviesTv(nomination, ctx) {
  const type = ctx.medium === 'tv' ? 'tv' : ctx.medium === 'movie'
    ? 'movie'
    : (nomination.medium === 'tv' ? 'tv' : 'movie')
  const results = await tmdbSearch(type, nomination.title)
  const doc = pickBestMatch(results, nomination, type)
  if (!doc) return null

  const date = dateOf(doc)
  if (!date || date > ctx.today) return null
  const year = Number(date.slice(0, 4)) || null
  const interp = ctx.interpretation || null

  const needsDetail = Boolean(interp && (
    interp.person || interp.title || interp.similarTo ||
    interp.language || interp.country || interp.excludeTitles?.length
  ))
  let detail = null
  if (needsDetail) {
    detail = await tmdbDetail(type, doc.id)
    if (!detail) return null
  }

  const ids = Array.isArray(doc.genre_ids) && doc.genre_ids.length
    ? doc.genre_ids
    : (detail?.genres || []).map((genre) => genre.id)
  const genreNames = type === 'tv' ? TV_GENRES : MOVIE_GENRES
  const genreLabel = ids.slice(0, 2).map((id) => genreNames[id]).filter(Boolean).join(' · ')

  let titleMatch = true
  if (interp) {
    // Explicit exclusions: titles, overviews, collections and keywords.
    if (interp.excludeTitles?.length) {
      const haystack = nameKey([
        titleOf(doc), doc.original_title, doc.original_name, doc.overview,
        detail?.belongs_to_collection?.name,
        ...detailKeywords(detail).map((keyword) => keyword.name),
      ].filter(Boolean).join(' '))
      if (interp.excludeTitles.some((term) => {
        const key = nameKey(term)
        return key && haystack.includes(key)
      })) return null
    }

    // Calm / avoid genres: never hand an anxious user something intense.
    const avoidIds = resolveGenreIds(type, interp.avoid)
    if (avoidIds.some((id) => ids.includes(id))) return null
    if (interp.calm) {
      // TMDB does not guarantee genre_ids ordering, so require at least one
      // gentle genre (Animation / Family / Comedy / Kids) rather than checking
      // only ids[0] — otherwise Animation/Family/Fantasy films get dropped.
      const gentleIds = type === 'tv' ? [16, 35, 10751, 10762] : [16, 10751, 35]
      if (!ids.some((id) => gentleIds.includes(id))) return null
    }

    if (interp.title) {
      const want = interp.title
      const wantKey = nameKey(want)
      const titleHit = [doc.title, doc.name, doc.original_title, doc.original_name]
        .filter(Boolean)
        .some((value) => titleMatchScore(value, want) > 0 || nameKey(value).includes(wantKey))
      let extraHit = false
      if (!titleHit && detail) {
        const collectionKey = nameKey(detail.belongs_to_collection?.name)
        if (collectionKey && (collectionKey.includes(wantKey) || wantKey.includes(collectionKey.replace(/ collection$/, '')))) {
          extraHit = true
        }
        if (!extraHit) {
          const companies = [...(detail.production_companies || []), ...(detail.networks || [])]
          if (companies.some((company) => nameContainsTokens(company.name, want) || nameKey(company.name).includes(wantKey))) {
            extraHit = true
          }
        }
        if (!extraHit) {
          const keywords = detailKeywords(detail)
          if (keywords.some((keyword) => {
            const key = nameKey(keyword.name)
            return key && (key.includes(wantKey) || wantKey.includes(key))
          })) extraHit = true
        }
      }
      titleMatch = Boolean(titleHit || extraHit)
    }

    if (interp.similarTo) {
      const seedKey = nameKey(interp.similarTo)
      const titleHay = nameKey([doc.title, doc.name, doc.original_title, doc.original_name].filter(Boolean).join(' '))
      const collectionKey = nameKey(detail?.belongs_to_collection?.name)
      const overviewKey = nameKey(doc.overview || detail?.overview)
      if (seedKey && (titleHay.includes(seedKey) || (collectionKey && collectionKey.includes(seedKey)) || overviewKey.includes(seedKey))) {
        return null
      }
    }

    if (interp.person && detail) {
      const want = interp.person
      const role = interp.personRole || ''
      const nameMatches = (name) => nameKey(name) === nameKey(want) || nameContainsTokens(name, want)
      const credits = detail.credits || {}
      const crew = Array.isArray(credits.crew) ? credits.crew : []
      const cast = Array.isArray(credits.cast) ? credits.cast : []
      const createdBy = Array.isArray(detail.created_by) ? detail.created_by : []
      const directed = crew.some((member) =>
        ['Director', 'Writer', 'Screenplay', 'Story'].includes(member.job) && nameMatches(member.name)) ||
        createdBy.some((member) => nameMatches(member.name))
      const acted = cast.some((member) => nameMatches(member.name))
      if (role === 'director' && !directed) return null
      if (role === 'actor' && !acted) return null
      if (!role && !directed && !acted) return null
      if (role === 'both' && !directed && !acted) return null
    }

    if (interp.decade && (!year || year < interp.decade || year > interp.decade + 9)) return null

    if (interp.language) {
      const language = detail?.original_language || doc.original_language || ''
      if (!language || language.toLowerCase() !== interp.language.toLowerCase()) return null
    }

    if (interp.country) {
      const countries = (detail?.origin_country || doc.origin_country || []).map((code) => String(code).toUpperCase())
      if (!countries.includes(interp.country.toUpperCase())) return null
    }
  }

  const pick = {
    id: `tmdb-${type}-${doc.id}`,
    title: titleOf(doc),
    medium: type,
    year,
    meta: genreLabel || (type === 'tv' ? 'TV show' : 'Movie'),
    rating: Number.isFinite(doc.vote_average) ? Math.round(doc.vote_average * 10) / 10 : 0,
    tagline: nomination.tagline || nomination.why || '',
    blurb: nomination.blurb || String(doc.overview || ''),
    image: TMDB_IMAGE_BASE + (doc.poster_path || doc.backdrop_path),
  }
  if (interp?.title) pick._titleMatch = titleMatch
  if (ids.length) pick._genres = ids.map((id) => genreNames[id]).filter(Boolean)
  if (detail?.belongs_to_collection?.name) pick._franchise = detail.belongs_to_collection.name
  // Primary credited creator for diversity selection: series creator for TV,
  // director for films. Kept internal and stripped before responding.
  const createdBy = (Array.isArray(detail?.created_by) ? detail.created_by : [])
    .map((member) => String(member?.name || '').trim()).filter(Boolean)
  const directors = (Array.isArray(detail?.credits?.crew) ? detail.credits.crew : [])
    .filter((member) => member?.job === 'Director')
    .map((member) => String(member?.name || '').trim()).filter(Boolean)
  const primaryCreator = type === 'tv' ? (createdBy[0] || directors[0]) : (directors[0] || createdBy[0])
  if (primaryCreator) pick._creator = primaryCreator
  return pick
}

export async function discoverMoviesTv(intent, options) {
  const type = intent === 'tv' ? 'tv' : 'movie'
  return runDiscovery({
    medium: type,
    options,
    verify: verifyMoviesTv,
    count: 8,
  })
}
