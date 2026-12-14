import type { CatalogItem } from '../../data/catalog-items'
import { isSquareArtwork, mediaFor } from '../../data/catalog'
import { ratingText } from '../../shortlist'
import { HeartIcon } from '../icons'
import CoverArt from '../CoverArt'
import { cn } from '../../utils'
import { ListenMini } from './ListenControls'

interface AlsoCardProps {
  item: CatalogItem
  saved: boolean
  /** This is the shortlist's rank-1 pick, so it carries the Top pick badge. */
  isTopPick?: boolean
  onMakeTop: (id: string) => void
  onToggleFav: (id: string) => void
}

export default function AlsoCard({ item, saved, isTopPick, onMakeTop, onToggleFav }: AlsoCardProps) {
  const media = mediaFor(item.medium)

  return (
    <article className={cn('also-card', 'is-clickable', isTopPick && 'is-top-pick')}>
      {/* The whole card is the promotion control; Save and the listen
          controls sit above the overlay so they never reorder the
          shortlist. */}
      <button
        type="button"
        className="also-open"
        aria-label={`Make ${item.title} the top pick`}
        title="Make this the top pick"
        onClick={() => onMakeTop(item.id)}
      />
      <div
        className={cn('also-poster', isSquareArtwork(item.medium) && 'is-square')}
        style={{ ['--p1' as string]: item.p1, ['--p2' as string]: item.p2 }}
        aria-hidden="true"
      >
        {item.emoji}
        <CoverArt item={item} />
      </div>
      <div className="also-body">
        <div className="also-title-row">
          <div className="also-heading">
            {isTopPick && <span className="also-top-flag">Top pick</span>}
            <h3 className="also-title">{item.title}</h3>
            <p className="also-meta">
              {item.year > 0 ? `${item.year} · ` : ''}{media.label} · {item.meta}
              {item.rating > 0 ? ` · ★ ${ratingText(item)}` : ''}
            </p>
          </div>
          <span className="also-badge" title={media.label}>{media.icon}</span>
        </div>
        <p className="also-why">{item.why}</p>
        <div className="also-actions">
          <button
            type="button"
            className={cn('mini-btn', 'fav-mini', saved && 'is-saved')}
            aria-pressed={saved}
            onClick={() => onToggleFav(item.id)}
          >
            <HeartIcon />
            <span className="fav-label">{saved ? 'Saved' : 'Save'}</span>
          </button>
          <ListenMini item={item} />
        </div>
      </div>
    </article>
  )
}
