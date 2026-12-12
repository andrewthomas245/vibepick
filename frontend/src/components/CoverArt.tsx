import { useEffect, useState } from 'react'
import { coverUrl, searchBook } from '../openlibrary'
import { searchMusic } from '../music'
import { searchPodcast } from '../podcasts'
import { searchTmdb } from '../tmdb'
import { cn } from '../utils'

interface CoverArtProps {
  /** Any catalog item — media without an image source render nothing. */
  item: { id: string; medium: string; title: string; show?: string; artist?: string; image?: string }
}

/** URLs that have painted at least once. Remounts of a known URL skip
 *  the fade-in entirely so placeholder posters never flash on rotate,
 *  make-top or screen navigation — the browser already has the bytes. */
const loadedImages = new Set<string>()

/**
 * Resolves real cover art for an item and renders it over the mock
 * gradient poster:
 *   book          -> Open Library cover (frontend-direct, no key)
 *   movie / tv    -> TMDB poster (via the backend proxy, key stays secret)
 *   podcast       -> iTunes show artwork (via the backend proxy, keyless)
 *   album / song  -> iTunes album artwork (via the backend proxy, keyless)
 * Anything else, a failed lookup, or a missing cover falls back to the
 * existing emoji poster automatically (this returns null).
 *
 * Podcast catalog entries are episodes, so shows are matched by their
 * `show` name; music matches on `title` + `artist`.
 *
 * Instances are keyed by item id at every call site, so the item never
 * changes within one instance — no reset handling is needed.
 */
export default function CoverArt({ item }: CoverArtProps) {
  // Engine items arrive with their real artwork attached — no lookup.
  const direct = item.image ?? null

  const [src, setSrc] = useState<string | null>(null)
  // A URL we've shown before starts life loaded: no fade, no flash.
  const [loaded, setLoaded] = useState(() => direct != null && loadedImages.has(direct))

  // All lookup inputs packed into one derived primitive: the effect's
  // dependency array is a single stable slot, immune to the "deps
  // changed size" class of HMR warnings no matter how fields evolve.
  const lookupKey = direct
    ? null
    : JSON.stringify([item.medium, item.title, item.show ?? '', item.artist ?? ''])

  useEffect(() => {
    if (lookupKey == null) return
    const [medium, title, show, artist] = JSON.parse(lookupKey) as [string, string, string, string]
    const supported = ['book', 'movie', 'tv', 'podcast', 'album', 'song'].includes(medium)
    if (!supported) return
    let cancelled = false

    let lookup: Promise<string | null>
    if (medium === 'book') {
      lookup = searchBook(title).then((hit) => (hit && hit.coverId != null ? coverUrl(hit.coverId, 'L') : null))
    } else if (medium === 'podcast') {
      lookup = searchPodcast(show || title).then((hit) => (hit ? hit.artwork : null))
    } else if (medium === 'album' || medium === 'song') {
      lookup = searchMusic(title, artist || undefined, medium).then((hit) => (hit ? hit.artwork : null))
    } else {
      lookup = searchTmdb(title, medium as 'movie' | 'tv').then((hit) => (hit ? hit.poster : null))
    }

    lookup.then((url) => {
      if (cancelled || !url) return
      setSrc(url)
    })
    return () => {
      cancelled = true
    }
  }, [lookupKey])

  const url = direct ?? src
  if (!url) return null

  const settle = () => {
    loadedImages.add(url)
    setLoaded(true)
  }

  return (
    <img
      className={cn('poster-img', (loaded || loadedImages.has(url)) && 'is-loaded')}
      src={url}
      alt=""
      loading="lazy"
      // Cached images can be complete before React attaches onLoad;
      // the ref callback closes that gap.
      ref={(node) => {
        if (node?.complete) settle()
      }}
      onLoad={settle}
    />
  )
}
