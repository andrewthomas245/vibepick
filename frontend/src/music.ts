/* =====================================================================
   VibePick — music artwork (albums + songs) via the backend's iTunes
   Search proxy. Keyless, same pattern as podcasts: Apple's CDN artwork,
   fetched server-side because the API blocks browser-direct calls.
   ===================================================================== */

export interface MusicHit {
  title: string
  artist: string | null
  artwork: string
}

/** Per-session memo so every card showing the same track shares one request. */
const cache = new Map<string, Promise<MusicHit | null>>()

export function searchMusic(
  title: string,
  artist: string | undefined,
  type: 'album' | 'song',
): Promise<MusicHit | null> {
  const key = `${type}:${title.trim().toLowerCase()}|${(artist || '').trim().toLowerCase()}`
  if (!title.trim()) return Promise.resolve(null)
  if (!cache.has(key)) cache.set(key, fetchMusic(title.trim(), (artist || '').trim(), type))
  return cache.get(key)!
}

async function fetchMusic(title: string, artist: string, type: 'album' | 'song'): Promise<MusicHit | null> {
  try {
    const params = new URLSearchParams({ title, type })
    if (artist) params.set('artist', artist)
    const response = await fetch(`/api/music/search?${params}`)
    if (!response.ok) return null
    const data = (await response.json()) as { found?: boolean; title?: string; artwork?: string; artist?: string | null }
    if (!data.found || !data.artwork) return null
    return {
      title: String(data.title ?? title),
      artist: data.artist ?? null,
      artwork: data.artwork,
    }
  } catch {
    // Backend down or network error: fall back to the mock poster.
    return null
  }
}
