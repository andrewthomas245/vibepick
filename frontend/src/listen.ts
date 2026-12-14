/* =====================================================================
   VibePick - "listen" resolution (preview + store destinations)

   One request per item per session, cached by medium/title/artist:
     GET /api/listen?medium=song|album|podcast&title=...&artist=...

   Songs get Apple's 30-second preview plus Spotify and Apple Music
   links. Albums and podcasts get links only: an album has no single
   clip, and Apple exposes full episodes rather than short podcast clips.

   Store links start as public search pages and are upgraded to the exact
   item when the backend can match it (Apple always; Spotify when
   credentials are configured).
   ===================================================================== */

export type ListenMedium = 'song' | 'album' | 'podcast'

export interface ListenInfo {
  /** 30-second Apple preview URL, or null when none is available. */
  previewUrl: string | null
  /** Exact Spotify URL when resolvable, otherwise a search deep link. */
  spotifyUrl: string
  /** True when spotifyUrl points at the exact track/show. */
  exact: boolean
  /** Exact Apple Music / Apple Podcasts page, or that store's search page. */
  appleUrl: string
}

const cache = new Map<string, Promise<ListenInfo>>()

export function spotifySearchUrl(title: string, artist?: string | null): string {
  const query = [title, artist].filter(Boolean).join(' ')
  return `https://open.spotify.com/search/${encodeURIComponent(query)}`
}

/** Apple Music (songs, albums) or Apple Podcasts (shows) search page. */
export function appleSearchUrl(
  medium: ListenMedium,
  title: string,
  artist?: string | null,
): string {
  const term = medium === 'podcast' ? title : [title, artist].filter(Boolean).join(' ')
  const host = medium === 'podcast' ? 'podcasts.apple.com/us/search' : 'music.apple.com/us/search'
  return `https://${host}?term=${encodeURIComponent(term)}`
}

/* ---------------------------------------------------------------- app links */

interface SpotifyClick {
  button: number
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  preventDefault: () => void
}

const CONTENT_TYPES = new Set(['track', 'album', 'artist', 'playlist', 'show', 'episode'])

/** https://open.spotify.com/track/ID -> spotify:track:ID (opens the app). */
export function spotifyAppUri(webUrl: string): string | null {
  try {
    const url = new URL(webUrl)
    if (url.hostname !== 'open.spotify.com') return null
    const parts = url.pathname.split('/').filter(Boolean)
    // Localised links look like /intl-de/track/ID.
    if (parts[0]?.startsWith('intl-')) parts.shift()
    const [type, id] = parts
    if (!CONTENT_TYPES.has(type) || !id || !/^[A-Za-z0-9]+$/.test(id)) return null
    return `spotify:${type}:${id}`
  } catch {
    return null
  }
}

/** Spotify's search URI, e.g. spotify:search:Fleetwood%20Mac%20Dreams. */
export function spotifySearchUri(query: string): string {
  return `spotify:search:${encodeURIComponent(query)}`
}

function isMobileClient(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true
  // iPadOS reports itself as Macintosh, but has touch.
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1
}

/**
 * Desktop browsers send open.spotify.com links to the web player, so on
 * Windows/macOS we try the app URI first and fall back to the web link if
 * the app does not take focus. Mobile is left to the anchor: Spotify's
 * universal/app links already open the installed app.
 */
export function openSpotifyFromClick(
  event: SpotifyClick,
  webUrl: string,
  appUri: string | null,
): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return
  }
  if (!appUri || isMobileClient()) return

  event.preventDefault()
  let leftPage = false
  const onBlur = () => {
    leftPage = true
  }
  window.addEventListener('blur', onBlur)

  window.setTimeout(() => {
    window.removeEventListener('blur', onBlur)
    // Still focused: no handler claimed the scheme (app not installed),
    // so finish on the always-working web player.
    if (!leftPage && document.visibilityState === 'visible') {
      window.location.href = webUrl
    }
  }, 1400)

  try {
    window.location.href = appUri
  } catch {
    window.location.href = webUrl
  }
}

function cacheKey(medium: ListenMedium, title: string, artist?: string | null) {
  return `${medium}:${title.trim().toLowerCase()}:${(artist || '').trim().toLowerCase()}`
}

export function fetchListen(
  medium: ListenMedium,
  title: string,
  artist?: string | null,
): Promise<ListenInfo> {
  const key = cacheKey(medium, title, artist)
  const hit = cache.get(key)
  if (hit) return hit

  const fallback = spotifySearchUrl(title, medium === 'song' ? artist : null)
  const appleFallback = appleSearchUrl(medium, title, artist)

  const request = (async (): Promise<ListenInfo> => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 8000)
    try {
      const params = new URLSearchParams({ medium, title })
      if (artist) params.set('artist', artist)
      const response = await fetch(`/api/listen?${params.toString()}`, { signal: controller.signal })
      if (!response.ok) throw new Error(`listen ${response.status}`)

      const data = (await response.json()) as {
        previewUrl?: unknown
        spotifyUrl?: unknown
        exact?: unknown
        appleUrl?: unknown
      }

      return {
        previewUrl: typeof data.previewUrl === 'string' && data.previewUrl ? data.previewUrl : null,
        spotifyUrl: typeof data.spotifyUrl === 'string' && data.spotifyUrl ? data.spotifyUrl : fallback,
        exact: data.exact === true,
        appleUrl: typeof data.appleUrl === 'string' && data.appleUrl ? data.appleUrl : appleFallback,
      }
    } catch {
      // Transient failure or timeout: don't poison the session cache, so a
      // later visit can try again. The store links still work via search.
      cache.delete(key)
      return { previewUrl: null, spotifyUrl: fallback, exact: false, appleUrl: appleFallback }
    } finally {
      window.clearTimeout(timer)
    }
  })()

  cache.set(key, request)
  return request
}
