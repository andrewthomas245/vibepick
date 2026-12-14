/* =====================================================================
   VibePick - Spotify link resolution

   "Open in Spotify" should land on the exact track or show, but that
   needs a Spotify app. Spotify's Client Credentials flow is free and
   keyless to the browser: the ID and secret stay in backend/.env and
   are only used here, server-side.

   When the two variables are absent (the default), this degrades to
   Spotify's public search deep link - still a working destination, just
   less precise. Nothing throws and the frontend needs no changes.

   Note: Spotify's own 30-second preview URLs were removed for new apps
   in November 2024, so audio previews come from Apple's iTunes API
   instead (see /api/listen in server.js).
   ===================================================================== */

const TOKEN_URL = 'https://accounts.spotify.com/api/token'
const API_BASE = 'https://api.spotify.com/v1'
const CACHE_TTL_MS = 12 * 60 * 60 * 1000

const cache = new Map()
let token = null
let tokenExpiry = 0

function spotifyConfigured() {
  return Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET)
}

/** Case/punctuation-insensitive comparison ("Don't" == "Dont"). */
function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** "Song - 2004 Remaster" still matches "Song"; "Song (feat. X)" too. */
function sameName(a, b) {
  if (!a || !b) return false
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `)
}

export function spotifySearchUrl(title, artist) {
  const query = [title, artist].filter(Boolean).join(' ')
  return `https://open.spotify.com/search/${encodeURIComponent(query)}`
}

async function accessToken() {
  if (token && Date.now() < tokenExpiry) return token

  const basic = Buffer.from(
    `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`,
  ).toString('base64')

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  })
  if (!response.ok) throw new Error(`Spotify token ${response.status}`)

  const data = await response.json()
  if (!data.access_token) throw new Error('Spotify token missing')

  token = data.access_token
  const ttl = Math.max(60, Number(data.expires_in) || 3600) * 1000
  tokenExpiry = Date.now() + ttl - 60_000
  return token
}

/**
 * Resolves an exact Spotify URL for a song, album or podcast show.
 * Returns { url, exact }. `exact` is false when we only have a search link.
 */
export async function resolveSpotify(medium, title, artist) {
  const query = [title, artist].filter(Boolean).join(' ')
  const fallback = spotifySearchUrl(title, medium === 'podcast' ? '' : artist)

  if (!spotifyConfigured() || !title.trim()) {
    return { url: fallback, exact: false }
  }

  const cacheKey = `${medium}:${query.toLowerCase()}`
  const cached = cache.get(cacheKey)
  if (cached && cached.expires > Date.now()) return cached.value

  try {
    const access = await accessToken()
    const type = medium === 'podcast' ? 'show' : medium === 'album' ? 'album' : 'track'
    const url = new URL(`${API_BASE}/search`)
    url.searchParams.set('q', query)
    url.searchParams.set('type', type)
    url.searchParams.set('limit', '5')
    url.searchParams.set('market', 'US')

    const response = await fetch(url, { headers: { Authorization: `Bearer ${access}` } })
    if (!response.ok) throw new Error(`Spotify search ${response.status}`)

    const data = await response.json()
    const items = type === 'show'
      ? data.shows?.items
      : type === 'album'
        ? data.albums?.items
        : data.tracks?.items
    const wantedTitle = normalize(title)
    const wantedArtist = normalize(artist)

    const match = (items || []).find((entry) => {
      if (!entry?.external_urls?.spotify) return false
      if (!sameName(normalize(entry.name), wantedTitle)) return false
      if (type !== 'show' && wantedArtist) {
        return (entry.artists || []).some((person) => {
          const name = normalize(person?.name)
          return Boolean(name) && (name.includes(wantedArtist) || wantedArtist.includes(name))
        })
      }
      return true
    })

    const value = match
      ? { url: match.external_urls.spotify, exact: true }
      : { url: fallback, exact: false }

    cache.set(cacheKey, { value, expires: Date.now() + CACHE_TTL_MS })
    return value
  } catch {
    // A missing/invalid key or a Spotify hiccup should never break the
    // card: fall back to the search deep link and try again next time.
    return { url: fallback, exact: false }
  }
}
