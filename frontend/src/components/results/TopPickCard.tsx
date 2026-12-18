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
  /** Favorite detail variant: no rotate, saved-on framing. */
  favorite?: boolean
  /** True when this card holds the shortlist's rank-1 pick. */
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
  favorite,
  rankOne = true,
  autoplay = false,
  onToggleFav,
  onRotate,
}: TopPickCardProps) {
  const media = mediaFor(item.medium)

  return (
    <article className={cn('top-pick', animate && 'is-new', favorite && 'is-favorite')}>
      <div
        className={cn('pick-poster', isSquareArtwork(item.medium) && 'is-square')}
        style={{ ['--p1' as string]: item.p1, ['--p2' as string]: item.p2 }}
      >
        <span className="poster-emoji" aria-hidden="true">{item.emoji}</span>
        <CoverArt item={item} />
        {rankOne && <span className="poster-flag">Top pick</span>}
      </div>
      <div className="pick-info">
        <h1 className="pick-title" data-screen-title tabIndex={-1}>{item.title}</h1>
        <p className="pick-meta">
          {item.year > 0 && <>{item.year} <span className="dot">·</span> </>}
          {media.label} <span className="dot">·</span> {item.meta}
          {item.rating > 0 && <> <span className="dot">·</span> ★ {ratingText(item)}</>}
        </p>
        <p className="pick-why">“{item.tagline}”</p>
        <p className="pick-blurb">{item.blurb}</p>
        <ListenBar item={item} autoplay={autoplay} />
        <div className="pick-actions">
          <button
            type="button"
            className={cn('btn', 'ghost', 'fav-btn', saved && 'is-saved')}
            aria-label={saved ? 'Remove from favorites' : 'Add to favorites'}
            aria-pressed={saved}
            onClick={() => onToggleFav(item.id)}
          >
            <HeartIcon />
            <span className="fav-label">
              {saved ? (favorite ? 'Remove' : 'Saved') : 'Save'}
            </span>
          </button>
          {!favorite && onRotate && (
            <button
              type="button"
              className="btn primary"
              aria-label="Feature another pick"
              title="Feature another pick — free, no session"
              onClick={onRotate}
            >
              ↻ Rotate
            </button>
          )}
        </div>
        <div className="pick-trust">
          <span className="trust-item verified">✓ Verified on {media.source}</span>
        </div>
      </div>
    </article>
  )
}
