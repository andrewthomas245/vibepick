/* =====================================================================
   VibePick backend — the API server.

   Keeps third-party credentials out of the frontend bundle. All
   endpoints are GET and answer JSON:
     /api/discover, /api/interpret, /api/health, /api/cities,
     /api/weather, /api/tmdb/search, /api/music/search,
     /api/podcast/search, /api/listen
   (see the route handlers below for their parameters)
     GET /api/health
     GET /api/tmdb/search?type=movie|tv&title=...

   Runs two ways:
     - Locally / traditional host:  npm start  (or `npm run dev` for
       --watch + --env-file=.env hot reloading)
     - On Vercel: declared as the "backend" service in vercel.json
       (entrypoint server.js). Vercel calls the default export per
       request with the original /api/* path — the listen block below
       never runs there.
   ===================================================================== */

import { createServer } from 'node:http'
import { discoverMoviesTv } from './engine.js'
import { discoverBooks } from './books.js'
import { discoverPodcasts } from './podcasts.js'
import { discoverMusic } from './music.js'
import { discoverSurprise } from './surprise.js'
import { generateCardCopy } from './why.js'
import { interpretMood } from './interpret.js'
import { sanitizeCustomMood } from './sanitize.js'
import { resolveSpotify } from './spotify.js'
import { llmConfigured } from './llm.js'
import { errorInfo, normalizeError } from './errors.js'
import { normalizeWeather, describeWeatherCode } from './weather.js'

const PORT = Number(process.env.PORT || 8787)

/* ------------------------------------------------------------------ TMDB */

const TMDB_BASE = 'https://api.themoviedb.org/3'
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500'

/** Accepts either the v3 API key or the v4 read access token. */
function tmdbAuthHeaders() {
  const key = process.env.TMDB_API_KEY
  if (!key) return null
  if (key.startsWith('eyJ')) return { Authorization: `Bearer ${key}` }
  return { api_key: key }
}

const tmdbCache = new Map()

/* -------------------------------------------------------------- Podcasts */

const ITUNES_BASE = 'https://itunes.apple.com/search'

/** Public Apple destination for an item the API could not match exactly. */
function appleSearchUrl(medium, title, artist) {
  const term = medium === 'podcast' ? title : [title, artist].filter(Boolean).join(' ')
  const host = medium === 'podcast' ? 'podcasts.apple.com/us/search' : 'music.apple.com/us/search'
  return `https://${host}?term=${encodeURIComponent(term)}`
}

/**
 * Podcast artwork via Apple's iTunes Search API — free, keyless, and it
 * covers the same directory Podcast Index seeded from. (Podcast Index
 * requires credentials; if we add them later this endpoint can swap
 * sources without any frontend change.)
 */
const itunesCache = new Map()

/**
 * Music artwork via the same iTunes Search API: `entity=album` matches
 * collectionName + artistName, `entity=song` matches trackName. Song
 * artwork is the parent album's cover, which is exactly what we show.
 */
async function itunesMusic(entity, title, artist) {
  const term = artist ? `${title} ${artist}` : title
  const cacheKey = `music:${entity}:${term.trim().toLowerCase()}`
  if (itunesCache.has(cacheKey)) return itunesCache.get(cacheKey)

  let result = { found: false }
  try {
    const url = `${ITUNES_BASE}?term=${encodeURIComponent(term)}&media=music&entity=${entity}&limit=8`
    const response = await fetch(url, {
      headers: { accept: 'application/json', 'User-Agent': 'VibePickDev/1.0' },
    })
    if (response.ok) {
      const data = await response.json()
      const docs = Array.isArray(data.results) ? data.results : []
      const wanted = title.trim().toLowerCase()
      const wantedArtist = artist ? artist.trim().toLowerCase() : ''
      const name = (doc) => String((entity === 'album' ? doc.collectionName : doc.trackName) || '')
      const withArt = docs.filter((doc) => typeof doc.artworkUrl100 === 'string' && doc.artworkUrl100)
      const matches = withArt.filter((doc) => name(doc).toLowerCase() === wanted)
      const byArtist = wantedArtist
        ? matches.filter((doc) => String(doc.artistName || '').toLowerCase().includes(wantedArtist))
        : []
      const match = byArtist[0] || matches[0] || withArt[0] || null
      if (match) {
        result = {
          found: true,
          source: 'itunes',
          type: entity,
          title: name(match) || title,
          // iTunes thumbnails come as 100x100; the same CDN path serves
          // the 600x600 crop.
          artwork: String(match.artworkUrl100).replace(/\/\d+x\d+bb/, '/600x600bb'),
          artist: typeof match.artistName === 'string' ? match.artistName : null,
          itunesId: typeof match.collectionId === 'number'
            ? match.collectionId
            : (typeof match.trackId === 'number' ? match.trackId : null),
          // Songs carry a 30-second Apple preview. Albums do not, so the
          // field is simply null there and the UI never sees a dead button.
          previewUrl: typeof match.previewUrl === 'string' && match.previewUrl
            ? match.previewUrl
            : null,
          // The Apple destination: a song's own track page, or the album.
          appleUrl: (entity === 'album'
            ? (typeof match.collectionViewUrl === 'string' ? match.collectionViewUrl : null)
            : (typeof match.trackViewUrl === 'string' ? match.trackViewUrl : null))
            || (typeof match.collectionViewUrl === 'string' ? match.collectionViewUrl : null),
        }
      }
    }
  } catch {
    result = { found: false }
  }
  itunesCache.set(cacheKey, result)
  return result
}

async function itunesSearch(show) {
  const cacheKey = `podcast:${show.trim().toLowerCase()}`
  if (itunesCache.has(cacheKey)) return itunesCache.get(cacheKey)

  let result = { found: false }
  try {
    const url = `${ITUNES_BASE}?term=${encodeURIComponent(show)}&media=podcast&entity=podcast&limit=8`
    const response = await fetch(url, {
      headers: { accept: 'application/json', 'User-Agent': 'VibePickDev/1.0' },
    })
    if (response.ok) {
      const data = await response.json()
      const docs = Array.isArray(data.results) ? data.results : []
      const wanted = show.trim().toLowerCase()
      const withArt = docs.filter((doc) => typeof doc.artworkUrl600 === 'string' && doc.artworkUrl600)
      const match =
        withArt.find((doc) => String(doc.collectionName || '').toLowerCase() === wanted) ||
        withArt.find((doc) => String(doc.collectionName || '').toLowerCase().includes(wanted)) ||
        withArt[0] || null
      if (match) {
        result = {
          found: true,
          source: 'itunes',
          title: String(match.collectionName ?? show),
          artwork: match.artworkUrl600,
          itunesId: typeof match.collectionId === 'number' ? match.collectionId : null,
          creator: typeof match.artistName === 'string' ? match.artistName : null,
          appleUrl: typeof match.collectionViewUrl === 'string' ? match.collectionViewUrl : null,
        }
      }
    }
  } catch {
    result = { found: false }
  }
  itunesCache.set(cacheKey, result)
  return result
}

async function tmdbSearch(type, title) {
  const cacheKey = `${type}:${title.trim().toLowerCase()}`
  if (tmdbCache.has(cacheKey)) return tmdbCache.get(cacheKey)

  const auth = tmdbAuthHeaders()
  if (!auth) {
    const result = { error: 'TMDB_API_KEY is not configured' }
    tmdbCache.set(cacheKey, result)
    return result
  }

  const headers = { accept: 'application/json' }
  let url = `${TMDB_BASE}/search/${type === 'tv' ? 'tv' : 'movie'}?query=${encodeURIComponent(title)}&include_adult=false`
  if (auth.api_key) url += `&api_key=${encodeURIComponent(auth.api_key)}`
  if (auth.Authorization) headers.Authorization = auth.Authorization

  let result = { found: false }
  try {
    const response = await fetch(url, { headers })
    if (response.ok) {
      const data = await response.json()
      const docs = Array.isArray(data.results) ? data.results : []
      const wanted = title.trim().toLowerCase()
      const withPoster = docs.filter((doc) => typeof doc.poster_path === 'string' && doc.poster_path)
      const name = (doc) => String(doc.title || doc.name || '')
      const date = (doc) => String(doc.release_date || doc.first_air_date || '')
      const match =
        withPoster.find((doc) => name(doc).toLowerCase() === wanted) ||
        withPoster.find((doc) => name(doc).toLowerCase().includes(wanted)) ||
        withPoster[0] || null
      if (match) {
        const year = date(match).slice(0, 4)
        result = {
          found: true,
          source: 'tmdb',
          type,
          tmdbId: match.id,
          title: name(match),
          year: year ? Number(year) : null,
          rating: typeof match.vote_average === 'number' ? match.vote_average : null,
          poster: TMDB_IMAGE_BASE + match.poster_path,
        }
      }
    }
  } catch {
    result = { found: false }
  }
  tmdbCache.set(cacheKey, result)
  return result
}

/* ------------------------------------------------------- city + weather */

const GEO_BASE = 'https://geocoding-api.open-meteo.com/v1/search'
const FORECAST_BASE = 'https://api.open-meteo.com/v1/forecast'
const CITY_TTL = 24 * 60 * 60 * 1000
const WEATHER_TTL = 30 * 60 * 1000

const cityCache = new Map()
const weatherCache = new Map()

/**
 * Open-Meteo geocoding — keyless, worldwide, and the same provider used
 * for the forecast below. Results are proxied through this service so
 * the browser has one origin, and cached per query for a day.
 */
async function searchCities(query) {
  const q = String(query || '').trim().slice(0, 80)
  if (q.length < 2) return []
  const cacheKey = q.toLowerCase()
  const cached = cityCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CITY_TTL) return cached.cities

  let cities = []
  try {
    const url = new URL(GEO_BASE)
    url.searchParams.set('name', q)
    url.searchParams.set('count', '8')
    url.searchParams.set('language', 'en')
    url.searchParams.set('format', 'json')
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    })
    if (response.ok) {
      const data = await response.json()
      cities = (Array.isArray(data.results) ? data.results : [])
        .filter((result) =>
          result && typeof result.name === 'string' &&
          Number.isFinite(Number(result.latitude)) && Number.isFinite(Number(result.longitude)) &&
          // GeoNames feature codes: PPL* are real populated places; skip
          // airports, heliports, hotels and other landmarks.
          (typeof result.feature_code !== 'string' || result.feature_code.startsWith('PPL')))
        .slice(0, 8)
        .map((result) => ({
          id: `geo-${result.id}`,
          city: result.name,
          country: typeof result.country === 'string' ? result.country : '',
          admin1: typeof result.admin1 === 'string' ? result.admin1 : '',
          lat: Number(result.latitude),
          lon: Number(result.longitude),
        }))
    }
  } catch { cities = [] }

  if (cityCache.size > 300) cityCache.clear()
  cityCache.set(cacheKey, { at: Date.now(), cities })
  return cities
}

/** Current conditions for a coordinate pair, cached for 30 minutes. */
async function currentWeather(lat, lon) {
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`
  const cached = weatherCache.get(cacheKey)
  if (cached && Date.now() - cached.at < WEATHER_TTL) return cached.data

  let data = { ok: false }
  try {
    const url = new URL(FORECAST_BASE)
    url.searchParams.set('latitude', String(lat))
    url.searchParams.set('longitude', String(lon))
    url.searchParams.set('current', 'temperature_2m,weather_code')
    url.searchParams.set('timezone', 'auto')
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    })
    if (response.ok) {
      const body = await response.json()
      const temp = Number(body?.current?.temperature_2m)
      const code = Number(body?.current?.weather_code)
      if (Number.isFinite(temp) && Number.isFinite(code)) {
        const { key, label, emoji } = describeWeatherCode(code, temp)
        data = { ok: true, temp: Math.round(temp), code, key, label, emoji }
      }
    }
  } catch { data = { ok: false } }

  if (weatherCache.size > 500) weatherCache.clear()
  weatherCache.set(cacheKey, { at: Date.now(), data })
  return data
}

/* ------------------------------------------------------------------ server */

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  })
  res.end(payload)
}

/**
 * Every /api/* route. Exported so the Vercel serverless wrapper
 * (api/[[...path]].js) can delegate here; when run as a plain server
 * the createServer call below uses the same function.
 */
export async function handleApi(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`)

  if (req.method === 'GET' && url.pathname === '/api/discover') {
    // Mood-driven discovery: movie/TV (TMDB), books (Open Library),
    // podcasts + music (iTunes). Unknown intents answer an explicit error;
    // failures never return a successful five and consume no client quota.
    const intent = url.searchParams.get('intent') || ''
    if (intent !== 'movie' && intent !== 'tv' && intent !== 'book' &&
        intent !== 'music' && intent !== 'podcast' && intent !== 'surprise') {
      sendJson(res, 200, { source: 'error', error: errorInfo('invalid_request') })
      return
    }
    const exclude = (url.searchParams.get('exclude') || '').split(',').map(s => s.trim()).filter(Boolean)
    // Free-text moods are untrusted input: strip/normalize once here
    // before the phrase reaches any search or LLM prompt.
    const customMood = sanitizeCustomMood(url.searchParams.get('custom') || '')
    try {
      const options = {
        mood: url.searchParams.get('mood') || '',
        customMood,
        // Accepts the profile key ("rain") or a legacy label ("Rainy").
        weather: normalizeWeather(url.searchParams.get('weather') || ''),
        exclude,
      }
      const result = intent === 'book'
        ? await discoverBooks(options)
        : intent === 'podcast'
          ? await discoverPodcasts(options)
          : intent === 'music'
            ? await discoverMusic(url.searchParams.get('format') === 'song' ? 'song' : 'album', options)
            : intent === 'surprise'
              ? await discoverSurprise(options)
              : await discoverMoviesTv(intent, options)
      const { picks, moodKey, interpretation, verification, error: discoveryError } = result
      if (picks.length === 5) {
        await generateCardCopy(
          picks,
          moodKey,
          customMood,
        )
        // _score is engine plumbing for surprise's cross-source
        // ranking; it never leaves the server.
        const clean = picks.map(({ _score, ...rest }) => rest)
        sendJson(res, 200, { source: 'engine', picks: clean, interpretation, verification })
        return
      }
      // Any failure (LLM outage/rate-limit/timeout/invalid output,
      // catalogue outage, or fewer than five verified nominees) is an
      // explicit error. The client shows it and consumes no quota.
      const failure = discoveryError || errorInfo('insufficient_verified')
      sendJson(res, 200, { source: 'error', error: normalizeError(failure), verification })
    } catch (error) {
      const failure = normalizeError(error)
      if (failure.code === 'server_error') console.error('[discover] unexpected error:', error)
      sendJson(res, 200, { source: 'error', error: failure })
    }
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/cities') {
    const query = (url.searchParams.get('q') || '').trim()
    const cities = await searchCities(query)
    sendJson(res, 200, { ok: true, cities })
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/weather') {
    const lat = Number(url.searchParams.get('lat'))
    const lon = Number(url.searchParams.get('lon'))
    if (!Number.isFinite(lat) || !Number.isFinite(lon) ||
        Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      sendJson(res, 400, { ok: false, error: 'Invalid coordinates' })
      return
    }
    const weather = await currentWeather(lat, lon)
    sendJson(res, 200, weather.ok ? weather : { ok: false })
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/interpret') {
    // Interpretation pre-warm: the client fires this the moment a
    // custom phrase is locked in at the quiz, so the temperature-0
    // read (in-memory cached, in-flight deduped) is already done by
    // the time the user clicks Find.
    const customMood = sanitizeCustomMood(url.searchParams.get('custom') || '')
    if (!customMood) {
      sendJson(res, 200, { ok: false })
      return
    }
    try {
      const interpretation = await interpretMood(customMood)
      sendJson(res, 200, { ok: true, mood: interpretation ? interpretation.baseMood : null })
    } catch {
      sendJson(res, 200, { ok: false })
    }
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      tmdb: Boolean(process.env.TMDB_API_KEY),
      llm: llmConfigured(),
      llmModel: process.env.LLM_MODEL || 'openai/gpt-oss-120b',
    })
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/tmdb/search') {
    const type = url.searchParams.get('type') === 'tv' ? 'tv' : 'movie'
    const title = (url.searchParams.get('title') || '').trim()
    if (!title) {
      sendJson(res, 400, { error: 'Missing title parameter' })
      return
    }
    const result = await tmdbSearch(type, title)
    if (result.error) {
      sendJson(res, 503, result)
      return
    }
    sendJson(res, 200, result)
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/music/search') {
    const type = url.searchParams.get('type') === 'song' ? 'song' : 'album'
    const title = (url.searchParams.get('title') || '').trim()
    const artist = (url.searchParams.get('artist') || '').trim()
    if (!title) {
      sendJson(res, 400, { error: 'Missing title parameter' })
      return
    }
    const result = await itunesMusic(type, title, artist)
    sendJson(res, 200, result)
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/podcast/search') {
    const show = (url.searchParams.get('show') || url.searchParams.get('title') || '').trim()
    if (!show) {
      sendJson(res, 400, { error: 'Missing show parameter' })
      return
    }
    const result = await itunesSearch(show)
    sendJson(res, 200, result)
    return
  }

  /* One stop for the "listen" row: a 30-second preview (songs only) plus
     exact Spotify and Apple destinations. Albums and podcasts return links
     only - an album has no single clip, and a podcast's "preview" URL is
     the whole episode. */
  if (req.method === 'GET' && url.pathname === '/api/listen') {
    const requested = url.searchParams.get('medium')
    const medium = requested === 'podcast' ? 'podcast' : requested === 'album' ? 'album' : 'song'
    const title = (url.searchParams.get('title') || '').trim()
    const artist = (url.searchParams.get('artist') || '').trim()
    if (!title) {
      sendJson(res, 400, { error: 'Missing title parameter' })
      return
    }

    let previewUrl = null
    let appleUrl = null
    if (medium === 'song') {
      const hit = await itunesMusic('song', title, artist)
      if (hit && hit.found) {
        previewUrl = hit.previewUrl || null
        appleUrl = hit.appleUrl || null
      }
    } else if (medium === 'album') {
      const hit = await itunesMusic('album', title, artist)
      if (hit && hit.found) appleUrl = hit.appleUrl || null
    } else {
      // Podcast picks are shows; the frontend sends the show name as title.
      const hit = await itunesSearch(title)
      if (hit && hit.found) appleUrl = hit.appleUrl || null
    }

    const spotify = await resolveSpotify(medium, title, artist)
    sendJson(res, 200, {
      previewUrl,
      spotifyUrl: spotify.url,
      exact: spotify.exact,
      // Exact track/album/show page when Apple matched, else its search page.
      appleUrl: appleUrl || appleSearchUrl(medium, title, artist),
    })
    return
  }

  sendJson(res, 404, { error: 'Not found' })
}

/* Local dev / traditional hosts: run as an always-on server. On Vercel
   (process.env.VERCEL set) the service entrypoint calls handleApi
   directly, so no listener is opened. */
if (!process.env.VERCEL) {
  const server = createServer(handleApi)
  server.listen(PORT, () => {
    console.log(`VibePick backend listening on http://localhost:${PORT}`)
    console.log(`TMDB key configured: ${process.env.TMDB_API_KEY ? 'yes' : 'no (set TMDB_API_KEY in backend/.env)'}`)
  })
}

/* Vercel services entrypoint (vercel.json → services.backend →
   entrypoint: server.js): the platform calls this per request. */
export { handleApi as default }
