/* =====================================================================
   VibePick - "listen" resolution (preview + Spotify destination)

   One request per item per session, cached by medium/title/artist:
     GET /api/listen?medium=song|podcast&title=...&artist=...

   Songs get Apple's 30-second preview and a Spotify link. Podcasts get
   the link only - Apple exposes full episodes, not short clips, and the
   first seconds are usually ads.

   The Spotify link starts as a public search deep link and is upgraded
   to the exact track/show when the backend has Spotify credentials.
   ===================================================================== */

export interface ListenInfo {
  /** 30-second Apple preview URL, or null when none is available. */
  previewUrl: string | null
  /** Exact Spotify URL when resolvable, otherwise a search deep link. */
  spotifyUrl: string
  /** True when spotifyUrl points at the exact track/show. */
  exact: boolean
}

const cache = new Map<string, Promise<ListenInfo>>()

export function spotifySearchUrl(title: string, artist?: string | null): string {
  const query = [title, artist].filter(Boolean).join(' ')
  return `https://open.spotify.com/search/${encodeURIComponent(query)}`
}

function cacheKey(medium: 'song' | 'podcast', title: string, artist?: string | null) {
  return `${medium}:${title.trim().toLowerCase()}:${(artist || '').trim().toLowerCase()}`
}

export function fetchListen(
  medium: 'song' | 'podcast',
  title: string,
  artist?: string | null,
): Promise<ListenInfo> {
  const key = cacheKey(medium, title, artist)
  const hit = cache.get(key)
  if (hit) return hit

  const fallback = spotifySearchUrl(title, medium === 'song' ? artist : null)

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
      }

      return {
        previewUrl: typeof data.previewUrl === 'string' && data.previewUrl ? data.previewUrl : null,
        spotifyUrl: typeof data.spotifyUrl === 'string' && data.spotifyUrl ? data.spotifyUrl : fallback,
        exact: data.exact === true,
      }
    } catch {
      // Transient failure or timeout: don't poison the session cache, so a
      // later visit can try again. The Spotify link still works via search.
      cache.delete(key)
      return { previewUrl: null, spotifyUrl: fallback, exact: false }
    } finally {
      window.clearTimeout(timer)
    }
  })()

  cache.set(key, request)
  return request
}
