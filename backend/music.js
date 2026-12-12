/* =====================================================================
   VibePick discovery engine — music via Last.fm tags (phase 2, chunk 3)

   Music is the one medium where mood organization already exists as a
   public taxonomy: community tags. "chillout", "breakup", "feel good"
   and "romantic" are literal Last.fm tags whose top albums/tracks are
   the community's canonical answer. This is the structured funnel
   iTunes and Deezer searches lack — both were probed and rejected
   (text-match junk: literal-title singles and stock-music outfits).

   Architecture unchanged: interpreted intent steers, deterministic
   scorer judges, rank 1 first. The tag IS the gate; pool position is
   the community's own ranking (a quality signal, not a gate); a
   random page is the draw mechanic. album.getinfo / track.getinfo
   (batched, best-effort) supply artwork, listener counts for scoring,
   top tags for the card meta, and wiki text to ground the LLM blurbs.

   Keyless by design: without LASTFM_API_KEY the caller returns no
   picks and the client falls back to the curated catalog, exactly like
   a failed generation.
   ===================================================================== */

import { interpretMood } from './interpret.js'
import { sanitizeCustomMood } from './sanitize.js'
import { PALETTES } from './engine.js'

const LFM_BASE = 'https://ws.audioscrobbler.com/2.0/'
const POOL_LIMIT = 50
const MAX_PAGE = 3              // the draw mechanic: random community page
const CANDIDATE_DEPTH = 8        // getinfo batch size before final ranking

/** Hand-verified mood → Last.fm tags (community mood taxonomy). */
const MUSIC_TAGS = {
  tired: ['chillout', 'acoustic', 'downtempo'],
  happy: ['feel good', 'summer', 'pop'],
  down: ['sad', 'melancholy', 'indie'],
  curious: ['experimental', 'psychedelic', 'jazz'],
  energetic: ['dance', 'electronic', 'rock'],
  romantic: ['love', 'romantic', 'soul'],
}

/** Interpreted genre → tag. Keywords are usually better tags than any
    genre translation, so this only covers the confident ones. */
const MUSIC_TAG_BY_GENRE = {
  'Romance': 'love', 'Comedy': 'feel good',
}

/* ---------------------------------------------------------------- helpers */

const API_KEY = () => process.env.LASTFM_API_KEY || ''

const TAG_TTL = 10 * 60 * 1000
const tagCache = new Map()

async function lfmCall(params) {
  const url = new URL(LFM_BASE)
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))
  url.searchParams.set('api_key', API_KEY())
  url.searchParams.set('format', 'json')
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error(`Last.fm ${response.status}`)
  return response.json()
}

async function tagTop(tag, format, page) {
  const cacheKey = `${format}:${tag.toLowerCase()}:${page}`
  const cached = tagCache.get(cacheKey)
  if (cached && Date.now() - cached.at < TAG_TTL) return cached.docs

  const method = format === 'song' ? 'tag.gettoptracks' : 'tag.gettopalbums'
  const data = await lfmCall({ method, tag, limit: String(POOL_LIMIT), page: String(page) })
  const docs = format === 'song'
    ? (data.tracks && Array.isArray(data.tracks.track) ? data.tracks.track : [])
    : (data.albums && Array.isArray(data.albums.album) ? data.albums.album : [])
  tagCache.set(cacheKey, { at: Date.now(), docs })
  return docs
}

async function getInfo(format, name, artist) {
  const method = format === 'song' ? 'track.getinfo' : 'album.getinfo'
  const data = await lfmCall({ method, artist, ...(format === 'song' ? { track: name } : { album: name }) })
  return format === 'song' ? (data.track || null) : (data.album || null)
}

const isUsable = (doc) => String(doc.name || '') && doc.artist && String(doc.artist.name || '')

const slug = (...parts) => parts.map((part) => String(part || '').trim().toLowerCase()).filter(Boolean).join('--')

const imageOf = (node, wantSize) => {
  const images = Array.isArray(node && node.image) ? node.image : []
  const found = images.find((image) => image.size === wantSize && image['#text'])
  return found ? found['#text'] : (images.length ? images[images.length - 1]['#text'] : '')
}

const capitalize = (text) => String(text).replace(/\b\w/g, (c) => c.toUpperCase())

/* --------------------------------------------------------------- discovery */

export async function discoverMusic(format, options) {
  const { mood, customMood, exclude } = options
  if (!API_KEY()) return { picks: [], moodKey: 'custom', interpretation: null }
  if (format !== 'album' && format !== 'song') return { picks: [], moodKey: 'custom', interpretation: null }

  let moodKey = ['tired', 'happy', 'down', 'curious', 'energetic', 'romantic'].includes(mood) ? mood : 'custom'
  let interpretation = null
  let gateTags = null

  if (moodKey === 'custom') {
    const phrase = sanitizeCustomMood(customMood)
    if (!phrase) return { picks: [], moodKey, interpretation: null }
    interpretation = await interpretMood(phrase)
    if (interpretation) {
      moodKey = interpretation.baseMood
      // Keywords ARE Last.fm tags ("breakup" is a canonical one) — the
      // inverted funnel is the happy path here too.
      gateTags = MUSIC_TAG_BY_GENRE[interpretation.genres[0]]
        ? [MUSIC_TAG_BY_GENRE[interpretation.genres[0]]]
        : interpretation.keywords.slice(0, 2).length
          ? interpretation.keywords.slice(0, 2)
          : MUSIC_TAGS[moodKey]
    } else {
      gateTags = phrase.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 4).slice(0, 2)
    }
  } else {
    gateTags = MUSIC_TAGS[moodKey]
  }

  if (!gateTags || !gateTags.length) gateTags = MUSIC_TAGS[moodKey] || ['pop']

  // Random page per tag = the draw mechanic; tags widen only when thin.
  let pool = []
  const seen = new Set()
  const seenArtists = new Set()
  for (const tag of gateTags.slice(0, 3)) {
    try {
      const docs = await tagTop(tag, format, 1 + Math.floor(Math.random() * MAX_PAGE))
      for (const doc of docs) {
        if (!isUsable(doc)) continue
        const id = `lfm-${format}-${slug(doc.artist.name, doc.name)}`
        const artistKey = String(doc.artist.name).trim().toLowerCase()
        if (seen.has(id) || seenArtists.has(artistKey)) continue  // one pick per artist: spread
        seen.add(id)
        seenArtists.add(artistKey)
        pool.push({ doc, tag })
        if (pool.length >= 14) break
      }
      if (pool.length >= 14) break
    } catch { /* best-effort tag */ }
  }

  if (!pool.length) return { picks: [], moodKey, interpretation }

  const excluded = new Set(exclude || [])

  // Community rank first (pool order = the tag's own top list), then a
  // getinfo batch on the top candidates for artwork, listeners, tags
  // and wiki grounding.
  const ranked = pool
    .map((entry, pos) => ({ ...entry, pos }))
    .sort((a, b) =>
      (b.tag === gateTags[0] ? 1 : 0) - (a.tag === gateTags[0] ? 1 : 0) ||
      a.pos - b.pos)
  const infos = await Promise.allSettled(
    ranked.slice(0, CANDIDATE_DEPTH).map(({ doc }) => getInfo(format, doc.name, doc.artist.name)))

  const enriched = ranked.slice(0, CANDIDATE_DEPTH).map((entry, index) => ({
    ...entry,
    info: infos[index].status === 'fulfilled' ? infos[index].value : null,
  }))

  // Fall through enriched candidates, then the raw pool, until five
  // have artwork.
  const picks = []
  const taken = new Set()
  for (const { doc, tag, info, pos } of [...enriched, ...ranked.map((entry) => ({ ...entry, info: null }))]) {
    if (picks.length >= 5) break
    const id = `lfm-${format}-${slug(doc.artist.name, doc.name)}`
    if (excluded.has(id) || taken.has(id)) continue
    const artist = String(doc.artist.name)
    const artwork = imageOf(info, 'extralarge') || imageOf(doc, 'extralarge') ||
      imageOf(info, 'large') || imageOf(doc, 'large')
    if (!artwork) continue

    const listeners = Number(info && info.listeners) || 0
    const topTag = info && info.tags && Array.isArray(info.tags.tag) && info.tags.tag[0]
      ? capitalize(String(info.tags.tag[0].name)) : ''
    const albumTitle = info && info.album ? String(info.album.title || '') : ''
    const wiki = typeof (info && info.wiki && info.wiki.content) === 'string' ? info.wiki.content : ''

    const meta = format === 'song'
      ? (albumTitle ? `${artist} · ${albumTitle}` : artist)
      : (topTag ? `${artist} · ${topTag}` : artist)

    picks.push({
      id,
      title: String(doc.name),
      medium: format === 'song' ? 'song' : 'album',
      year: null,        // Last.fm exposes no reliable release year
      meta,
      rating: 0,         // no ratings source; the UI hides the chip
      why: '',           // filled by the card-copy generator
      blurb: wiki ? wiki.replace(/\r/g, '').trim().slice(0, 400) : '',
      image: artwork,
      vibes: [moodKey, tag],
      emoji: format === 'song' ? '🎵' : '💿',
      p1: (PALETTES[moodKey] || PALETTES.custom)[0],
      p2: (PALETTES[moodKey] || PALETTES.custom)[1],
      // scoring inputs, stripped before returning. Pool position is the
      // community's own ranking of the tag, so earlier = more canonical.
      _score: (tag === gateTags[0] ? 1 : 0) * 2 +
        Math.max(0, pool.length - pos) * 0.12 +
        Math.log10(Math.max(1, listeners)) * 0.4 + Math.random() * 0.5,
    })
    taken.add(id)
  }

  picks.sort((a, b) => b._score - a._score)
  picks.forEach((pick) => { delete pick._score })
  return { picks: picks.slice(0, 5), moodKey, interpretation }
}
