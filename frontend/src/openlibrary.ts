/* =====================================================================
   VibePick — Open Library integration (books, phase 2 step 1)

   Frontend-direct (Open Library allows CORS and needs no key).
   Movies (TMDB) and podcasts (Podcast Index) will follow via the
   backend service, since those need secret keys.
   ===================================================================== */

export interface OpenLibraryHit {
  title: string
  author: string | null
  year: number | null
  coverId: number | null
  pages: number | null
  rating: number | null
}

interface OlDoc {
  title?: string
  author_name?: string[]
  first_publish_year?: number
  cover_i?: number
  ratings_average?: number
  number_of_pages_median?: number
}

const SEARCH_URL = 'https://openlibrary.org/search.json'

/** Per-session memo so every card showing the same book shares one request. */
const cache = new Map<string, Promise<OpenLibraryHit | null>>()

export function searchBook(title: string): Promise<OpenLibraryHit | null> {
  const key = title.trim().toLowerCase()
  if (!key) return Promise.resolve(null)
  if (!cache.has(key)) cache.set(key, fetchBook(title.trim()))
  return cache.get(key)!
}

async function fetchBook(title: string): Promise<OpenLibraryHit | null> {
  try {
    const params = new URLSearchParams({
      title,
      fields: 'key,title,author_name,first_publish_year,cover_i,ratings_average,number_of_pages_median',
      limit: '8',
    })
    const response = await fetch(`${SEARCH_URL}?${params}`)
    if (!response.ok) return null
    const data = (await response.json()) as { docs?: unknown }
    const docs = (Array.isArray(data.docs) ? data.docs : []) as OlDoc[]

    // Prefer an exact title match with a cover, then a loose match,
    // then anything with a cover at all.
    const wanted = title.toLowerCase()
    const withCover = docs.filter((doc) => typeof doc.cover_i === 'number')
    const match =
      withCover.find((doc) => (doc.title || '').toLowerCase() === wanted) ||
      withCover.find((doc) => (doc.title || '').toLowerCase().includes(wanted)) ||
      withCover[0] || null
    if (!match) return null

    return {
      title: String(match.title ?? title),
      author: match.author_name?.[0] ?? null,
      year: match.first_publish_year ?? null,
      coverId: match.cover_i ?? null,
      pages: match.number_of_pages_median ?? null,
      rating: match.ratings_average ?? null,
    }
  } catch {
    // Network error or blocked request: fall back to the mock poster.
    return null
  }
}

export function coverUrl(coverId: number, size: 'S' | 'M' | 'L' = 'M'): string {
  return `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg`
}
