import { useEffect, useState } from 'react'
import { coverUrl, searchBook } from '../openlibrary'
import { cn } from '../utils'

interface BookCoverProps {
  /** Any catalog item — non-books render nothing. */
  item: { id: string; medium: string; title: string }
}

/**
 * Looks the book up on Open Library and, when a cover exists, renders it
 * over the mock gradient poster. Non-books and failed lookups fall back
 * to the existing emoji poster automatically (this returns null).
 *
 * Instances are keyed by item id at every call site, so the item never
 * changes within one instance — no reset handling is needed.
 */
export default function BookCover({ item }: BookCoverProps) {
  const [src, setSrc] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (item.medium !== 'book') return
    let cancelled = false
    searchBook(item.title).then((hit) => {
      if (cancelled || !hit || hit.coverId == null) return
      setSrc(coverUrl(hit.coverId, 'L'))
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
