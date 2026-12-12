/* =====================================================================
   VibePick — podcast artwork via the backend's iTunes Search proxy

   No credentials involved: Apple's search is free and keyless, but it
   blocks browser-direct calls, so it rides the same /api proxy as TMDB.
   If Podcast Index credentials arrive later, only the backend changes.
   ===================================================================== */

export interface PodcastHit {
  title: string
  artwork: string
  itunesId: number | null
  creator: string | null
}

/** Per-session memo so every card showing the same show shares one request. */
const cache = new Map<string, Promise<PodcastHit | null>>()

export function searchPodcast(show: string): Promise<PodcastHit | null> {
  const key = show.trim().toLowerCase()
  if (!key) return Promise.resolve(null)
  if (!cache.has(key)) cache.set(key, fetchPodcast(show.trim()))
  return cache.get(key)!
}

async function fetchPodcast(show: string): Promise<PodcastHit | null> {
  try {
    const params = new URLSearchParams({ show })
    const response = await fetch(`/api/podcast/search?${params}`)
    if (!response.ok) return null
    const data = (await response.json()) as {
      found?: boolean
      title?: string
      artwork?: string
      itunesId?: number | null
      creator?: string | null
    }
    if (!data.found || !data.artwork) return null
    return {
      title: String(data.title ?? show),
      artwork: data.artwork,
      itunesId: data.itunesId ?? null,
      creator: data.creator ?? null,
    }
  } catch {
    // Backend down or network error: fall back to the mock poster.
    return null
  }
}
