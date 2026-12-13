import type { SavedItem } from '../../favorites'
import { historyDateParts } from '../../history'
import { mediaFor } from '../../data/catalog'
import TopPickCard from '../results/TopPickCard'

interface FavoriteDetailScreenProps {
  item: SavedItem
  onBack: () => void
  /** Removes the favorite; the parent returns to the list. */
  onRemove: (id: string) => void
}

export default function FavoriteDetailScreen({ item, onBack, onRemove }: FavoriteDetailScreenProps) {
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
        onToggleFav={onRemove}
      />

      <p className="fair-note results-fair-note">
        Favorites are independent of History — removing this never touches your discoveries.
      </p>
    </section>
  )
}
