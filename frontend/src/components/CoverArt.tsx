import { useEffect, useState } from 'react'
import { coverUrl, searchBook } from '../openlibrary'
import { searchTmdb } from '../tmdb'
import { cn } from '../utils'

interface CoverArtProps {
  /** Any catalog item — media without an image source render nothing. */
  item: { id: string; medium: string; title: string }
}

/**
 * Resolves real cover art for an item and renders it over the mock
 * gradient poster:
 *   book          -> Open Library cover (frontend-direct, no key)
 *   movie / tv    -> TMDB poster (via the backend proxy, key stays secret)
 * Anything else, a failed lookup, or a missing cover falls back to the
 * existing emoji poster automatically (this returns null).
 *
 * Instances are keyed by item id at every call site, so the item never
 * changes within one instance — no reset handling is needed.
 */
export default function CoverArt({ item }: CoverArtProps) {
  const [src, setSrc] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (item.medium !== 'book' && item.medium !== 'movie' && item.medium !== 'tv') return
    let cancelled = false

    const lookup: Promise<string | null> =
      item.medium === 'book'
        ? searchBook(item.title).then((hit) => (hit && hit.coverId != null ? coverUrl(hit.coverId, 'L') : null))
        : searchTmdb(item.title, item.medium).then((hit) => (hit ? hit.poster : null))

    lookup.then((url) => {
      if (cancelled || !url) return
      setSrc(url)
    })
    return () => {
      cancelled = true
    }
  }, [item.id, item.medium, item.title])

  if (!src) return null

  return (
    <img
      className={cn('poster-img', loaded && 'is-loaded')}
      src={src}
      alt=""
      loading="lazy"
      onLoad={() => setLoaded(true)}
    />
  )
}
