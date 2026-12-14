import type { CatalogItem } from '../../data/catalog-items'
import { isSquareArtwork, mediaFor } from '../../data/catalog'
import { ratingText } from '../../shortlist'
import { HeartIcon } from '../icons'
import CoverArt from '../CoverArt'
import { cn } from '../../utils'
import { ListenBar } from './ListenControls'

interface TopPickCardProps {
  item: CatalogItem
  saved: boolean
  /** Plays the reveal animation on mount (fresh build / rotate / make-top). */
  animate: boolean
  count: number
  /** History detail variant: "Saved pick" kicker instead of "Tonight's pick". */
  history?: boolean
  /** Favorite detail variant: no rank badge, no rotate, saved-on framing. */
  favorite?: boolean
  /**
   * True when this card holds the shortlist's rank-1 pick. The Top pick badge
   * and top-ranked framing belong to that pick wherever it is displayed, so
   * they are suppressed once a different card has been promoted into this slot.
   */
  rankOne?: boolean
  /** Start this song's preview automatically when the card appears. */
  autoplay?: boolean
  onToggleFav: (id: string) => void
  onRotate?: () => void
}

export default function TopPickCard({
  item,
  saved,
  animate,
  count,
  history,
  favorite,
  rankOne = true,
  autoplay = false,
  onToggleFav,
  onRotate,
}: TopPickCardProps) {
  const media = mediaFor(item.medium)
  const kicker = favorite
    ? `Saved favorite · ${media.label}`
    : history
      ? rankOne ? 'Saved pick · from this discovery' : 'Your pick · from this discovery'
      : rankOne ? `Tonight’s pick · top of ${count}` : `Your pick · one of ${count}`

  return (
    <article className={cn('top-pick', animate && 'is-new', favorite && 'is-favorite')}>
      <div
        className={cn('pick-poster', isSquareArtwork(item.medium) && 'is-square')}
        style={{ ['--p1' as string]: item.p1, ['--p2' as string]: item.p2 }}
      >
        <span className="poster-emoji" aria-hidden="true">{item.emoji}</span>
        <CoverArt item={item} />
        <span className="poster-medium">{media.icon} {media.label}</span>
        {rankOne && <span className="poster-flag">Top pick</span>}
        {item.rating > 0 && <span className="poster-rating">★ {item.rating.toFixed(1)}</span>}
      </div>
      <div className="pick-info">
        <p className="pick-kicker">
          <span className="draw-dot" aria-hidden="true" /> {kicker}
        </p>
        <h1 className="pick-title" data-screen-title tabIndex={-1}>{item.title}</h1>
        <p className="pick-meta">
          {item.year > 0 && <>{item.year} <span className="dot">·</span> </>}
          {media.label} <span className="dot">·</span> {item.meta}
          {item.rating > 0 && <> <span className="dot">·</span> ★ {ratingText(item)}</>}
        </p>
        <p className="pick-why">“{item.why}”</p>
        <p className="pick-blurb">{item.blurb}</p>
        <ListenBar item={item} autoplay={autoplay} />
        <div className="pick-actions">
          <button
            type="button"
            className={cn('btn', 'ghost', 'fav-btn', saved && 'is-saved')}
            aria-pressed={saved}
            onClick={() => onToggleFav(item.id)}
          >
            <HeartIcon />
            <span className="fav-label">
              {favorite ? 'Remove from favorites' : saved ? 'Saved to favorites' : 'Add to favorites'}
            </span>
          </button>
          {!favorite && onRotate && (
            <button
              type="button"
              className="btn primary"
              aria-label="Rotate — feature another pick"
              title="Feature another card from these five — free, uses no session"
              onClick={onRotate}
            >
              ↻ Rotate
            </button>
          )}
        </div>
        <div className="pick-trust">
          <span className="trust-item verified">✓ Verified on {media.source}</span>
          {favorite ? (
            <span className="trust-item">♡ Saved for later</span>
          ) : (
            <>
              {rankOne && <span className="trust-item">🔒 Top-ranked match</span>}
              <span className="trust-item">↻ Rotate is free</span>
            </>
          )}
        </div>
      </div>
    </article>
  )
}
