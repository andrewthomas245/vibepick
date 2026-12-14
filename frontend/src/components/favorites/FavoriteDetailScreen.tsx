import type { SavedItem } from '../../favorites'
import { historyDateParts } from '../../history'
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
  const savedOn = Number.isNaN(savedDate.getTime()) ? '' : historyDateParts(savedDate.toISOString()).date

  return (
    <section className="screen history-detail-screen favorite-detail-screen" aria-label="A saved favorite">
      <div className="history-detail-top">
        <button type="button" className="btn ghost sm back-link" onClick={onBack}>
          <span aria-hidden="true">←</span> Back to Favorites
        </button>
        <div className="context-chips">
          <span className="chip">{media.icon} {media.label}</span>
          {item.topPick && <span className="chip chip-top-pick">★ Top pick</span>}
          <span className="chip chip-verified">♡ Saved for later</span>
        </div>
        {savedOn && <span className="history-detail-when">Saved on {savedOn}</span>}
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
