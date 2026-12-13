import { useEffect, useRef, useState } from 'react'
import type { SavedItem } from '../../favorites'
import { isSquareArtwork, MEDIA } from '../../data/catalog'
import { MEDIA_ORDER } from '../../data/catalog-items'
import CoverArt from '../CoverArt'
import { cn } from '../../utils'

export type FavFilter = 'all' | (typeof MEDIA_ORDER)[number]

interface FavoritesScreenProps {
  saved: SavedItem[]
  filter: FavFilter
  onFilter: (filter: FavFilter) => void
  onBack: () => void
  onOpen: (id: string) => void
  onRemove: (id: string) => void
  onClearAll: () => void
  onStart: () => void
}

const TABS: Array<{ id: FavFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV shows' },
  { id: 'book', label: 'Books' },
  { id: 'album', label: 'Albums' },
  { id: 'song', label: 'Songs' },
  { id: 'podcast', label: 'Podcasts' },
]

export default function FavoritesScreen({
  saved,
  filter,
  onFilter,
  onBack,
  onOpen,
  onRemove,
  onClearAll,
  onStart,
}: FavoritesScreenProps) {
  // Two-step "Clear all" confirm, resets 3.2s after the first click
  // (component unmount also resets it, like the prototype's screen switch).
  const [confirmClear, setConfirmClear] = useState(false)
  const confirmTimerRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current)
  }, [])

  const counts: Record<string, number> = { all: saved.length }
  MEDIA_ORDER.forEach((medium) => { counts[medium] = 0 })
  saved.forEach((item) => {
    if (counts[item.medium] != null) counts[item.medium] += 1
  })

  const handleClear = () => {
    if (!saved.length) return
    if (!confirmClear) {
      setConfirmClear(true)
      confirmTimerRef.current = window.setTimeout(() => {
        confirmTimerRef.current = null
        setConfirmClear(false)
      }, 3200)
      return
    }
    if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current)
    setConfirmClear(false)
    onClearAll()
  }

  const filters = filter === 'all' ? MEDIA_ORDER : [filter]
  const groups = filters
    .map((medium) => ({ medium, items: saved.filter((item) => item.medium === medium) }))
    .filter((group) => group.items.length > 0)

  return (
    <section className="screen favorites-screen" aria-label="Your favorites">
      <div className="screen-head">
        <button type="button" className="btn ghost sm back-link" onClick={onBack}>
          <span aria-hidden="true">←</span> Back
        </button>
        <span className="eyebrow">Saved for later</span>
        <h1 data-screen-title tabIndex={-1}>Your favorites</h1>
        <p>Everything you've saved in this prototype, grouped by what it is.</p>
      </div>

      <div className="fav-toolbar">
        <div className="fav-tabs" role="group" aria-label="Filter favorites">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="fav-tab"
              aria-pressed={filter === tab.id}
              onClick={() => onFilter(tab.id)}
            >
              {tab.label} <span>{counts[tab.id] ?? 0}</span>
            </button>
          ))}
        </div>
        {saved.length > 0 && (
          <button
            type="button"
            className={cn('btn', 'ghost', 'sm', confirmClear && 'is-danger')}
            onClick={handleClear}
          >
            {confirmClear ? 'Click again to clear' : 'Clear all'}
          </button>
        )}
      </div>

      <div className="fav-body">
        {saved.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">♡</span>
            <h2>Nothing saved yet.</h2>
            <p>Tap the heart on any pick and it will show up here, sorted by category.</p>
            <button type="button" className="btn primary" onClick={onStart}>
              Find your first pick <span className="arrow" aria-hidden="true">→</span>
            </button>
          </div>
        ) : groups.length > 0 ? (
          groups.map(({ medium, items }) => (
            <section className="fav-group" aria-labelledby={`favGroup-${medium}`} key={medium}>
              <div className="fav-group-head">
                <h2 id={`favGroup-${medium}`}>{MEDIA[medium].plural}</h2>
                <span>{items.length} saved</span>
              </div>
              <div className="fav-grid">
                {items.map((item) => (
                  <article className="fav-card" key={item.id}>
                    <button
                      type="button"
                      className="fav-open"
                      aria-label={`View ${item.title}`}
                      title={`View ${item.title}`}
                      onClick={() => onOpen(item.id)}
                    />
                    <div
                      className={cn('fav-poster', isSquareArtwork(item.medium) && 'is-square')}
                      style={{ ['--p1' as string]: item.p1, ['--p2' as string]: item.p2 }}
                      aria-hidden="true"
                    >
                      {item.emoji}
                      <CoverArt item={item} />
                    </div>
                    <div className="fav-body">
                      {item.topPick && <span className="fav-top-flag">Top pick</span>}
                      <h3 className="fav-title">{item.title}</h3>
                      <p className="fav-meta">
                        {item.year} · {MEDIA[medium].label} · {item.meta}
                      </p>
                      <p className="fav-why">{item.why}</p>
                    </div>
                    <button
                      type="button"
                      className="icon-btn fav-remove"
                      aria-label={`Remove ${item.title} from favorites`}
                      title="Remove from favorites"
                      onClick={() => onRemove(item.id)}
                    >
                      <span aria-hidden="true">✕</span>
                    </button>
                  </article>
                ))}
              </div>
            </section>
          ))
        ) : (
          <div className="empty-state compact">
            <span className="empty-icon" aria-hidden="true">♡</span>
            <h2>No {(filter === 'all' ? MEDIA.movie : MEDIA[filter]).plural.toLowerCase()} saved yet.</h2>
            <p>Save something from your shortlist and it lands here.</p>
            <button type="button" className="btn ghost" onClick={() => onFilter('all')}>
              Show all favorites
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
