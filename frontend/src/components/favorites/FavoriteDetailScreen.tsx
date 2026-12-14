import type { SavedItem } from '../../favorites'
import { historyDateCompact } from '../../history'
import { mediaFor } from '../../data/catalog'
import TopPickCard from '../results/TopPickCard'

interface FavoriteDetailScreenProps {
  item: SavedItem
  /** The discovery this item came from, when it still exists in History. */
  sourceRecordId?: string
  onOpenSource?: (recordId: string) => void
  /** Start a saved song's preview automatically when its card opens. */
  autoplay: boolean
  onBack: () => void
  /** Removes the favorite; the parent returns to the list. */
  onRemove: (id: string) => void
}

export default function FavoriteDetailScreen({
  item,
  sourceRecordId,
  onOpenSource,
  autoplay,
  onBack,
  onRemove,
}: FavoriteDetailScreenProps) {
  const media = mediaFor(item.medium)
  const savedDate = new Date(item.savedAt)
  const savedOn = Number.isNaN(savedDate.getTime()) ? '' : historyDateCompact(savedDate.toISOString())

  return (
    <section className="screen history-detail-screen favorite-detail-screen" aria-label="A saved favorite">
      <div className="history-detail-top">
        <div className="history-detail-bar">
          <button type="button" className="btn ghost sm back-link" onClick={onBack}>
            <span aria-hidden="true">←</span> Back to Favorites
          </button>
          {savedOn && <span className="history-detail-when">Saved {savedOn}</span>}
        </div>
        <div className="history-detail-meta">
          <p className="history-meta-line">
            <span className="history-meta-item">
              {media.icon} {media.label}
              {item.topPick && <span className="history-meta-dot" aria-hidden="true">·</span>}
            </span>
            {item.topPick && (
              <span className="history-meta-item history-meta-top">★ Top pick</span>
            )}
          </p>
          <span className="chip chip-verified history-detail-status">♡ Saved for later</span>
        </div>
      </div>

      <TopPickCard
        item={item}
        saved
        animate={false}
        count={1}
        favorite
        rankOne={!!item.topPick}
        autoplay={autoplay}
        onToggleFav={onRemove}
      />

      {sourceRecordId && onOpenSource && (
        <div className="fav-source">
          <button
            type="button"
            className="btn ghost"
            onClick={() => onOpenSource(sourceRecordId)}
          >
            View the other four from this discovery
            <span className="arrow" aria-hidden="true">→</span>
          </button>
          <p>Opens the original five picks in History, with this one featured.</p>
        </div>
      )}

      <p className="fair-note results-fair-note">
        Favorites are independent of History — removing this never touches your discoveries.
      </p>
    </section>
  )
}
