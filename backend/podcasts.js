/* =====================================================================
   VibePick discovery — podcasts, nomination-first via iTunes.

   The LLM nominates ranked podcast shows (with card copy); each
   nomination is verified on the iTunes podcast directory by title
   (with host/network as a disambiguator), real artwork and a real
   episode count. Unverified nominations are dropped and the next
   verified show moves up.
   ===================================================================== */

import { runDiscovery } from './pipeline.js'
import { nameKey, nameContainsTokens, namesOverlap, titleMatchScore } from './text.js'
import { VibePickError } from './errors.js'

const ITUNES_BASE = 'https://itunes.apple.com/search'
const MIN_EPISODES = 10
const CACHE_TTL = 30 * 60 * 1000

const searchCache = new Map()

async function itunesPodcastSearch(term) {
  const key = nameKey(term)
  const cached = searchCache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.docs
  const url = new URL(ITUNES_BASE)
  url.searchParams.set('term', term)
  url.searchParams.set('media', 'podcast')
  url.searchParams.set('entity', 'podcast')
  url.searchParams.set('country', 'US')
  url.searchParams.set('limit', '25')
  let response
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  } catch (error) {
    throw new VibePickError('catalog_unavailable', `iTunes podcast request failed: ${error?.message || String(error)}`, {
      service: 'itunes',
    })
  }
  if (!response.ok) {
    throw new VibePickError('catalog_unavailable', `iTunes podcast search returned ${response.status}`, {
      service: 'itunes',
      status: response.status,
    })
  }
  let data
  try {
    data = await response.json()
  } catch {
    throw new VibePickError('catalog_unavailable', 'iTunes podcast search returned an invalid response', {
      service: 'itunes',
    })
  }
  const docs = Array.isArray(data.results) ? data.results : []
  if (searchCache.size > 500) searchCache.clear()
  searchCache.set(key, { at: Date.now(), docs })
  return docs
}

function creatorOverlap(doc, creator) {
  if (!creator) return false
  return namesOverlap(doc.artistName, creator) || nameContainsTokens(doc.artistName, creator) ||
    nameContainsTokens(creator, doc.artistName)
}

function docGenres(doc) {
  return (doc.genres || []).map((genre) =>
    String(typeof genre === 'object' ? (genre && genre.name) || '' : genre)).join(' ').toLowerCase()
}

export async function verifyPodcast(nomination, ctx) {
  const docs = await itunesPodcastSearch(nomination.title)
  const interp = ctx.interpretation || null
  const presetMood = ctx.options?.mood
  const cleanOnly = Boolean(interp?.calm) || ['tired', 'happy', 'down', 'romantic'].includes(presetMood)

  const candidates = []
  for (const doc of docs) {
    if (!String(doc.trackName || '') || !String(doc.artistName || '')) continue
    if (Number(doc.trackCount || 0) < MIN_EPISODES) continue
    if (!(doc.artworkUrl600 || doc.artworkUrl100)) continue
    if (cleanOnly && doc.contentAdvisoryRating === 'Explicit') continue
    const titleScore = titleMatchScore(doc.trackName, nomination.title)
    if (!titleScore) continue
    const overlap = creatorOverlap(doc, nomination.creator)
    if (titleScore < 2 && !overlap) continue
    if (titleScore < 3 && nomination.creator && !overlap) continue
    candidates.push({ doc, score: titleScore * 10 + (overlap ? 5 : 0) + Math.log10(Math.max(10, Number(doc.trackCount) || 10)) })
  }
  if (!candidates.length) return null
  candidates.sort((a, b) => b.score - a.score)
  const doc = candidates[0].doc
  const title = String(doc.trackName)
  const titleKey = nameKey(title)
  const interpTitleKey = interp?.title ? nameKey(interp.title) : ''
  const year = Number(String(doc.releaseDate || '').slice(0, 4)) || null

  let titleMatch = true
  if (interp) {
    if ((interp.excludeTitles || []).some((term) => {
      const key = nameKey(term)
      return key && titleKey.includes(key)
    })) return null
    if (interp.similarTo) {
      const seedKey = nameKey(interp.similarTo)
      if (seedKey && titleKey.includes(seedKey)) return null
    }
    if (interp.calm) {
      const hay = `${title} ${docGenres(doc)}`.toLowerCase()
      if (/(murder|serial killer|true crime|horror|terror|war\b)/i.test(hay)) return null
    }
    if (interp.decade && (!year || year < interp.decade || year > interp.decade + 9)) return null
    if (interpTitleKey) {
      titleMatch = titleKey.includes(interpTitleKey) || interpTitleKey.includes(titleKey) ||
        titleMatchScore(title, interp.title) > 0
    }
  }

  const artwork = doc.artworkUrl600 ||
    String(doc.artworkUrl100).replace(/\/\d+x\d+bb/, '/600x600bb')
  const pick = {
    id: `itunes-podcast-${doc.collectionId}`,
    title,
    medium: 'podcast',
    year,
    meta: `${Number(doc.trackCount) || 0} episodes`,
    rating: 0,
    tagline: nomination.tagline || nomination.why || '',
    blurb: nomination.blurb || `${doc.artistName}${docGenres(doc) ? ` · ${docGenres(doc)}` : ''}`,
    image: artwork,
  }
  if (interp?.title) pick._titleMatch = titleMatch
  if (doc.artistName) pick._creator = String(doc.artistName)
  const genreNames = [
    ...(Array.isArray(doc.genres) ? doc.genres : []).map((genre) =>
      typeof genre === 'object' ? (genre && genre.name) || '' : genre),
    doc.primaryGenreName,
  ].map((genre) => String(genre || '').trim()).filter(Boolean)
  if (genreNames.length) pick._genres = [...new Set(genreNames)]
  return pick
}

export async function discoverPodcasts(options) {
  return runDiscovery({
    medium: 'podcast',
    options,
    verify: verifyPodcast,
    count: 8,
  })
}
