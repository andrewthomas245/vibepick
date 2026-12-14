import { useEffect, useState } from 'react'
import type { CatalogItem } from '../../data/catalog-items'
import { appleSearchUrl, fetchListen, openSpotifyFromClick, spotifyAppUri, spotifySearchUri, spotifySearchUrl, type ListenInfo, type ListenMedium } from '../../listen'
import { getSnapshot, playPreview, stopPreview, togglePreview, usePreviewPlayer } from '../../previewPlayer'
import { AppleMusicIcon, ApplePodcastsIcon, PauseIcon, PlayIcon, SpotifyIcon } from '../icons'
import { cn } from '../../utils'

/** Songs and albums carry `artist` in the catalog; engine picks do too,
 *  but older saved picks may not - their meta starts with it. */
function musicArtist(item: CatalogItem): string | null {
  if (item.medium !== 'song' && item.medium !== 'album') return null
  const explicit = (item as { artist?: string }).artist
  if (typeof explicit === 'string' && explicit.trim()) return explicit.trim()
  const fromMeta = item.meta.split('·')[0]?.trim()
  return fromMeta || null
}

/** Catalog podcasts are episodes, so the Spotify query is their show. Engine
 *  podcast picks are shows already, with no `show` field. */
function podcastShow(item: CatalogItem): string {
  if (item.medium !== 'podcast') return ''
  const show = (item as { show?: string }).show
  return typeof show === 'string' && show.trim() ? show.trim() : item.title
}

/** Resolves preview + Spotify link once per item (session-cached). */
function useListenInfo(item: CatalogItem) {
  const supported = item.medium === 'song' || item.medium === 'album' || item.medium === 'podcast'
  const artist = musicArtist(item)
  const queryTitle = item.medium === 'podcast' ? podcastShow(item) : item.title
  const [info, setInfo] = useState<ListenInfo | null>(null)

  useEffect(() => {
    if (!supported) return
    let alive = true
    fetchListen(item.medium as ListenMedium, queryTitle, artist).then((next) => {
      if (alive) setInfo(next)
    })
    return () => {
      alive = false
    }
  }, [supported, item.medium, queryTitle, artist])

  return {
    supported,
    info,
    spotifyUrl: info?.spotifyUrl ?? spotifySearchUrl(queryTitle, artist),
    appleUrl: info?.appleUrl ?? appleSearchUrl(item.medium as ListenMedium, queryTitle, artist),
    appQuery: [queryTitle, artist].filter(Boolean).join(' '),
  }
}

function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

/** Featured-card listen row: play/pause + progress + store links. */
export function ListenBar({ item, autoplay = false }: { item: CatalogItem; autoplay?: boolean }) {
  const { supported, info, spotifyUrl, appleUrl, appQuery } = useListenInfo(item)
  const player = usePreviewPlayer()
  const previewUrl = info?.previewUrl ?? null

  // Autoplay follows the featured card: mount on a new find/rotate/make-top
  // starts the clip once its Apple preview URL resolves (songs only). The
  // parent stops any previous clip before swapping cards.
  useEffect(() => {
    if (!autoplay || item.medium !== 'song' || !previewUrl) return
    // Never hijack a clip the listener started themselves (for example an
    // alternative card's mini preview). The featured clip starts only when
    // the player is idle - after a find, rotate or promotion.
    if (getSnapshot().activeId !== null) return
    playPreview(item.id, previewUrl)
  }, [autoplay, item.id, item.medium, previewUrl])

  if (!supported) return null

  const appUri = info?.exact ? spotifyAppUri(spotifyUrl) : spotifySearchUri(appQuery)

  const isActive = player.activeId === item.id
  const status = isActive ? player.status : 'idle'
  const playing = status === 'playing'
  const checking = !info && item.medium === 'song'
  // The button is rendered from the first paint for songs (so the row does
  // not jump when the lookup lands) and dropped only if there is no clip.
  const showPlay = item.medium === 'song' && (checking || Boolean(info?.previewUrl))
  const progress = isActive ? player.progress : 0
  const total = isActive && player.duration > 0 ? player.duration : 30
  const percent = showPlay && total > 0 ? Math.min(100, (progress / total) * 100) : 0

  const label = checking
    ? 'Checking preview…'
    : status === 'playing'
      ? 'Playing preview from Apple Music'
      : status === 'paused'
        ? 'Preview paused'
        : status === 'error'
          ? 'Preview unavailable'
          : 'Play preview from Apple Music'

  const note = item.medium === 'podcast'
    ? 'Full episodes on Spotify or Apple Podcasts'
    : item.medium === 'album'
      ? 'Full album on Spotify or Apple Music'
      : status === 'error'
        ? 'Preview unavailable — full track on Spotify or Apple Music'
        : 'Full track on Spotify or Apple Music'

  const appleName = item.medium === 'podcast' ? 'Apple Podcasts' : 'Apple Music'

  return (
    <div className={cn('listen-bar', playing && 'is-playing', !showPlay && 'is-link-only')}>
      {showPlay && (
        <button
          type="button"
          className={cn('listen-play', checking && 'is-loading', status === 'error' && 'is-error')}
          disabled={checking}
          aria-busy={checking || undefined}
          aria-pressed={playing}
          aria-label={playing
            ? `Pause the preview of ${item.title}`
            : `Play a 30-second preview of ${item.title} from Apple Music`}
          onClick={() => {
            if (info?.previewUrl) togglePreview(item.id, info.previewUrl)
          }}
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
      )}

      {showPlay ? (
        <div className="listen-meter">
          <div className="listen-line">
            <span className="listen-label">{label}</span>
            <span className="listen-time">
              {formatTime(progress)} / {formatTime(total)}
            </span>
          </div>
          <div
            className="listen-progress"
            role="progressbar"
            aria-label={`Preview progress for ${item.title}`}
            aria-valuemin={0}
            aria-valuemax={Math.round(total)}
            aria-valuenow={Math.round(progress)}
          >
            <span style={{ width: `${percent}%` }} />
          </div>
        </div>
      ) : (
        <span className="listen-note" role={status === 'error' ? 'status' : undefined}>
          {note}
        </span>
      )}

      <div className="listen-links">
        <a
          className={cn('apple-link', item.medium === 'podcast' && 'apple-podcasts')}
          href={appleUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={`Open ${item.title} in ${appleName}`}
          onClick={stopPreview}
        >
          {item.medium === 'podcast' ? <ApplePodcastsIcon /> : <AppleMusicIcon />}
          <span>Open in {appleName}</span>
        </a>
        <a
          className="spotify-link"
          href={spotifyUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={`Open ${item.title} in Spotify`}
          onClick={(event) => {
            stopPreview()
            openSpotifyFromClick(event, spotifyUrl, appUri)
          }}
        >
          <SpotifyIcon />
          <span>Open in Spotify</span>
        </a>
      </div>
    </div>
  )
}

/** Alternative-card controls: compact preview + store links. */
export function ListenMini({ item }: { item: CatalogItem }) {
  const { supported, info, spotifyUrl, appleUrl, appQuery } = useListenInfo(item)
  const player = usePreviewPlayer()

  if (!supported) return null

  const appUri = info?.exact ? spotifyAppUri(spotifyUrl) : spotifySearchUri(appQuery)
  const isActive = player.activeId === item.id
  const playing = isActive && player.status === 'playing'
  const hasPreview = item.medium === 'song' && Boolean(info?.previewUrl)
  const percent = isActive && player.duration > 0
    ? Math.min(100, (player.progress / player.duration) * 100)
    : 0
  const appleName = item.medium === 'podcast' ? 'Apple Podcasts' : 'Apple Music'

  return (
    <>
      {hasPreview && info?.previewUrl && (
        <button
          type="button"
          className={cn('mini-btn', 'listen-mini', playing && 'is-playing')}
          aria-pressed={playing}
          aria-label={playing
            ? `Pause the preview of ${item.title}`
            : `Play a 30-second preview of ${item.title}`}
          onClick={() => togglePreview(item.id, info.previewUrl as string)}
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
          <span>{playing ? 'Pause' : 'Preview'}</span>
          {playing && (
            <span
              className="listen-mini-progress"
              style={{ width: `${percent}%` }}
              aria-hidden="true"
            />
          )}
        </button>
      )}

      <span className="mini-links">
        <a
          className={cn('mini-btn', 'listen-mini', 'apple-mini', item.medium === 'podcast' && 'apple-mini-podcasts')}
          href={appleUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${item.title} in ${appleName}`}
          title={`Open ${item.title} in ${appleName}`}
          onClick={stopPreview}
        >
          {item.medium === 'podcast' ? <ApplePodcastsIcon /> : <AppleMusicIcon />}
          <span>{item.medium === 'podcast' ? 'Podcasts' : 'Apple Music'}</span>
        </a>

        <a
          className="mini-btn listen-mini spotify-mini"
          href={spotifyUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${item.title} in Spotify`}
          title={`Open ${item.title} in Spotify`}
          onClick={(event) => {
            stopPreview()
            openSpotifyFromClick(event, spotifyUrl, appUri)
          }}
        >
          <SpotifyIcon />
          <span>Spotify</span>
        </a>
      </span>
    </>
  )
}
