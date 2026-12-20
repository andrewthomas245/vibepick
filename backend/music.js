/* =====================================================================
   VibePick discovery — music (albums / individual songs), nomination-first
   with strict iTunes verification.

   The LLM nominates a ranked list of real releases (rank 1 = top pick)
   with card copy. iTunes confirms every nomination by title + artist
   with real artwork (and a real album length for albums); unverified
   nominations are thrown out and the next verified release moves up.
   Explicit artist requests ("five Britney Spears songs") are enforced
   on the verified artist credit, with an iTunes artist-catalogue top-up
   if the nominations run short.
   ===================================================================== */

import { runDiscovery, PALETTES } from './pipeline.js'
import { nameContainsTokens, nameKey, titleMatchScore } from './text.js'
import { VibePickError } from './errors.js'

const ITUNES_BASE = 'https://itunes.apple.com/search'
const MIN_ALBUM_TRACKS = 5
const CACHE_TTL = 30 * 60 * 1000

const verifyCache = new Map()
const artistPoolCache = new Map()

const normalize = (text) =>
  String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim()

function artistMatches(candidate, requested) {
  return nameContainsTokens(candidate, requested) || nameContainsTokens(requested, candidate)
}

/** Strict verification: iTunes confirms title + artist + artwork. */
async function verifyOnItunes(entity, title, artist) {
  const cacheKey = `${entity}:${nameKey(title)}|${nameKey(artist)}`
  const cached = verifyCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.doc

  const url = new URL(ITUNES_BASE)
  url.searchParams.set('term', `${title} ${artist}`.toLowerCase().replace(/[^\w\s&]+/g, ' ').replace(/\s+/g, ' ').trim())
  url.searchParams.set('media', 'music')
  url.searchParams.set('entity', entity)
  url.searchParams.set('country', 'US')
  url.searchParams.set('limit', '12')

  let response
  try {
    response = await fetch(url, {
      headers: { accept: 'application/json', 'User-Agent': 'VibePickDev/1.0' },
      signal: AbortSignal.timeout(12000),
    })
  } catch (error) {
    throw new VibePickError('catalog_unavailable', `iTunes music request failed: ${error?.message || String(error)}`, {
      service: 'itunes',
    })
  }
  if (!response.ok) {
    throw new VibePickError('catalog_unavailable', `iTunes music search returned ${response.status}`, {
      service: 'itunes',
      status: response.status,
    })
  }
  let data
  try {
    data = await response.json()
  } catch {
    throw new VibePickError('catalog_unavailable', 'iTunes music search returned an invalid response', {
      service: 'itunes',
    })
  }
  const docs = Array.isArray(data.results) ? data.results : []
  const name = (candidate) => String((entity === 'album' ? candidate.collectionName : candidate.trackName) || '')
  let best = null
  for (const candidate of docs) {
    if (!candidate || !candidate.artworkUrl100) continue
    if (entity === 'album' && Number(candidate.trackCount || 0) < MIN_ALBUM_TRACKS) continue
    if (!candidate.artistName || !artistMatches(candidate.artistName, artist)) continue
    const titleScore = titleMatchScore(name(candidate), title)
    if (!titleScore) continue
    const score = titleScore * 10 + (normalize(candidate.artistName) === normalize(artist) ? 3 : 0)
    if (!best || score > best.score) best = { candidate, score }
  }
  const doc = best ? best.candidate : null
  if (verifyCache.size > 800) verifyCache.clear()
  verifyCache.set(cacheKey, { at: Date.now(), doc })
  return doc
}

/** iTunes catalogue search for one artist — backup for explicit artist requests. */
async function itunesArtistPool(entity, artist) {
  const cacheKey = `${entity}:${normalize(artist)}`
  const cached = artistPoolCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.docs

  const url = new URL(ITUNES_BASE)
  url.searchParams.set('term', artist)
  url.searchParams.set('media', 'music')
  url.searchParams.set('entity', entity)
  url.searchParams.set('attribute', 'artistTerm')
  url.searchParams.set('country', 'US')
  url.searchParams.set('limit', '50')

  let response
  try {
    response = await fetch(url, {
      headers: { accept: 'application/json', 'User-Agent': 'VibePickDev/1.0' },
      signal: AbortSignal.timeout(12000),
    })
  } catch (error) {
    throw new VibePickError('catalog_unavailable', `iTunes artist search failed: ${error?.message || String(error)}`, {
      service: 'itunes',
    })
  }
  if (!response.ok) {
    throw new VibePickError('catalog_unavailable', `iTunes artist search returned ${response.status}`, {
      service: 'itunes',
      status: response.status,
    })
  }
  let data
  try {
    data = await response.json()
  } catch {
    throw new VibePickError('catalog_unavailable', 'iTunes artist search returned an invalid response', {
      service: 'itunes',
    })
  }
  const raw = Array.isArray(data.results) ? data.results : []
  const usable = raw.filter((candidate) =>
    candidate &&
    typeof candidate.artistName === 'string' &&
    artistMatches(candidate.artistName, artist) &&
    typeof candidate.artworkUrl100 === 'string' && candidate.artworkUrl100 &&
    (entity !== 'album' || Number(candidate.trackCount || 0) >= MIN_ALBUM_TRACKS + 1))
  const exact = usable.filter((candidate) =>
    normalize(candidate.artistName).replace(/^the /, '') === normalize(artist).replace(/^the /, ''))
  const docs = [...exact, ...usable.filter((candidate) => !exact.includes(candidate))]
  artistPoolCache.set(cacheKey, { at: Date.now(), docs })
  return docs
}

const HARSH_MUSIC_GENRES = [
  'metal', 'rap', 'hip-hop', 'hip hop', 'punk', 'hard rock', 'electronic',
  'dance', 'techno', 'house', 'dubstep', 'trance', 'industrial', 'screamo',
]

function makeMusicPick(format, doc, nomination, tagline = '', blurb = '') {
  const artist = String(doc.artistName || '')
  const title = format === 'album' ? String(doc.collectionName || '') : String(doc.trackName || '')
  const year = Number(String(doc.releaseDate || '').slice(0, 4)) || null
  const genreLabel = String(doc.primaryGenreName || '')
  const albumTitle = format === 'song' && doc.collectionName ? String(doc.collectionName) : ''
  return {
    id: `itunes-${format}-${format === 'album' ? doc.collectionId : doc.trackId}`,
    title,
    artist,
    medium: format === 'song' ? 'song' : 'album',
    year,
    meta: albumTitle ? `${artist} · ${albumTitle}` : (genreLabel ? `${artist} · ${genreLabel}` : artist),
    rating: 0,
    tagline: nomination?.tagline || nomination?.why || tagline || '',
    blurb: nomination?.blurb || blurb || '',
    image: String(doc.artworkUrl100).replace(/\/\d+x\d+bb/, '/600x600bb'),
  }
}

export async function verifyMusic(nomination, ctx) {
  const format = ctx.format === 'album' || ctx.medium === 'album' ? 'album' : 'song'
  const artist = nomination.creator || ''
  if (!artist) return null
  const doc = await verifyOnItunes(format, nomination.title, artist)
  if (!doc) return null

  const credit = String(doc.artistName || '')
  const title = format === 'album' ? String(doc.collectionName || '') : String(doc.trackName || '')
  const year = Number(String(doc.releaseDate || '').slice(0, 4)) || null
  const genre = String(doc.primaryGenreName || '').toLowerCase()
  const interp = ctx.interpretation || null

  let titleMatch = true
  if (interp) {
    if (interp.artist && !artistMatches(credit, interp.artist)) return null
    if ((interp.excludeTitles || []).some((term) => {
      const key = nameKey(term)
      return key && (nameKey(title).includes(key) || nameKey(credit).includes(key))
    })) return null
    if (interp.similarTo) {
      const seedKey = nameKey(interp.similarTo)
      if (seedKey && (nameKey(credit).includes(seedKey) || nameKey(title).includes(seedKey))) return null
    }
    if (interp.calm) {
      if (doc.contentAdvisoryRating === 'Explicit' || doc.trackExplicitness === 'explicit') return null
      if (HARSH_MUSIC_GENRES.some((token) => genre.includes(token))) return null
    } else if (interp.avoid?.length) {
      // Light genre guard for explicit avoid requests (e.g. "no country").
      const avoidTokens = interp.avoid.map((name) => name.toLowerCase())
      if (avoidTokens.some((token) => token && genre.includes(token))) return null
    }
    if (interp.decade && (!year || year < interp.decade || year > interp.decade + 9)) return null
    if (interp.title) {
      titleMatch = titleMatchScore(title, interp.title) > 0 || nameKey(title).includes(nameKey(interp.title))
    }
  }

  const pick = makeMusicPick(format, doc, nomination)
  if (interp?.title) pick._titleMatch = titleMatch
  if (doc.primaryGenreName) pick._genres = [String(doc.primaryGenreName)]
  return pick
}

function decorateFallback(picks, moodKey) {
  return picks.map((pick) => ({
    ...pick,
    vibes: [moodKey],
    emoji: pick.medium === 'song' ? '🎵' : '💿',
    p1: (PALETTES[moodKey] || PALETTES.custom)[0],
    p2: (PALETTES[moodKey] || PALETTES.custom)[1],
  }))
}

export async function discoverMusic(format, options) {
  const entity = format === 'album' ? 'album' : 'song'
  const result = await runDiscovery({
    medium: entity,
    format: entity,
    options,
    verify: verifyMusic,
    count: 8,
  })
  if (result.picks.length === 5 || result.error) return result

  // Explicit-artist safety net: top up from iTunes' artist catalogue.
  const artist = result.interpretation?.artist
  if (!artist || result.interpretation?.calm) return result
  const excluded = new Set(options?.exclude || [])
  const docs = await itunesArtistPool(entity, artist)
  const seenTitles = new Set()
  const fallback = []
  for (const doc of docs) {
    const pick = makeMusicPick(entity, doc, null)
    if (!pick.title || excluded.has(pick.id) || seenTitles.has(nameKey(pick.title))) continue
    seenTitles.add(nameKey(pick.title))
    fallback.push(pick)
    if (fallback.length >= 5) break
  }
  if (fallback.length < 5) return result
  const moodKey = result.moodKey || result.interpretation?.baseMood || 'custom'
  return { ...result, picks: decorateFallback(fallback, moodKey) }
}
