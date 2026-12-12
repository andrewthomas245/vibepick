/* =====================================================================
   VibePick — TMDB integration (movies + TV, via the local backend)

   The API key lives in backend/.env, never in this bundle. Requests go
   through the Vite dev proxy (/api -> http://localhost:8787).
   ===================================================================== */

export interface TmdbHit {
  title: string
  year: number | null
  rating: number | null
  poster: string
  tmdbId: number
}

/** Per-session memo so every card showing the same title shares one request. */
const cache = new Map<string, Promise<TmdbHit | null>>()

export function searchTmdb(title: string, type: 'movie' | 'tv'): Promise<TmdbHit | null> {
  const key = `${type}:${title.trim().toLowerCase()}`
  if (!title.trim()) return Promise.resolve(null)
  if (!cache.has(key)) cache.set(key, fetchTmdb(title.trim(), type))
  return cache.get(key)!
}

async function fetchTmdb(title: string, type: 'movie' | 'tv'): Promise<TmdbHit | null> {
  try {
    const params = new URLSearchParams({ title, type })
    const response = await fetch(`/api/tmdb/search?${params}`)
    if (!response.ok) return null
    const data = (await response.json()) as { found?: boolean; title?: string; poster?: string; tmdbId?: number; year?: number | null; rating?: number | null }
    if (!data.found || !data.poster || typeof data.tmdbId !== 'number') return null
    return {
      title: String(data.title ?? title),
      year: data.year ?? null,
      rating: data.rating ?? null,
      poster: data.poster,
      tmdbId: data.tmdbId,
    }
  } catch {
    // Backend down or network error: fall back to the mock poster.
    return null
  }
}
