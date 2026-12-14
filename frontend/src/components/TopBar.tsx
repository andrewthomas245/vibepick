import { useEffect, useRef, useState } from 'react'
import { DAILY_SESSION_LIMIT, formatResetShort, msUntilReset, sessionsRemaining } from '../sessions'
import { MusicIcon } from './icons'
import { cn } from '../utils'

/** Developer-only controls (session reset) exist for local runs;
    `vite build` statically removes this entire block from the bundle. */
const SHOW_DEV_TOOLS = import.meta.env.DEV

interface TopBarProps {
  onHome: () => void
  onHistory: () => void
  onFavorites: () => void
  onResetSessions: () => void
  autoplay: boolean
  onToggleAutoplay: () => void
  favCount: number
  historyCount: number
}

export default function TopBar({
  onHome,
  onHistory,
  onFavorites,
  onResetSessions,
  autoplay,
  onToggleAutoplay,
  favCount,
  historyCount,
}: TopBarProps) {
  const [devOpen, setDevOpen] = useState(false)
  const devToolsRef = useRef<HTMLDivElement>(null)
  const devTriggerRef = useRef<HTMLButtonElement>(null)

  const remaining = sessionsRemaining()
  const out = remaining === 0
  const resetIn = formatResetShort(msUntilReset())
  const sessionTitle = out
    ? `No recommendation sessions left today. Resets in ${resetIn}.`
    : `${remaining} of ${DAILY_SESSION_LIMIT} recommendation sessions left today. Resets in ${resetIn}.`

  // Close the prototype popover on Escape or an outside click,
  // like the prototype's global handlers.
  useEffect(() => {
    if (!devOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!devToolsRef.current?.contains(event.target as Node)) setDevOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDevOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [devOpen])

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button type="button" className="logo" onClick={onHome}>
          <span className="logo-mark" aria-hidden="true">✦</span>
          <span className="logo-copy">
            <span className="logo-name">VibePick</span>
            <span className="logo-tag">Your mood. Your moment. Your pick.</span>
          </span>
        </button>
        <div className="top-actions">
          <span
            className={cn('session-pill', remaining === 1 && 'is-low', out && 'is-empty')}
            title={sessionTitle}
            aria-label={out
              ? 'No recommendation sessions left today'
              : `${remaining} of ${DAILY_SESSION_LIMIT} recommendation sessions today`}
          >
            <span className="session-dot" aria-hidden="true" />
            <span>
              <span>{remaining}/{DAILY_SESSION_LIMIT}</span>
              <span className="session-pill-word"> sessions</span>
            </span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={autoplay}
            aria-label="Autoplay music previews"
            className={cn('autoplay-pill', autoplay && 'is-on')}
            title={autoplay
              ? 'Autoplay is on — music previews play automatically after a find, rotate, or making a song the top pick.'
              : 'Autoplay is off — turn on to play music previews automatically.'}
            onClick={onToggleAutoplay}
          >
            <span className="autoplay-icon" aria-hidden="true"><MusicIcon /></span>
            <span className="autoplay-label">Autoplay</span>
            <span className="autoplay-track" aria-hidden="true">
              <span className="autoplay-thumb" />
            </span>
          </button>
          {SHOW_DEV_TOOLS && (
            <div className="dev-tools" ref={devToolsRef}>
              <button
                type="button"
                className="dev-reset-trigger"
                ref={devTriggerRef}
                aria-haspopup="dialog"
                aria-expanded={devOpen}
                aria-controls="devPopover"
                title="Developer only: reset the daily session limit"
                onClick={() => setDevOpen((open) => !open)}
              >
                <span className="dev-reset-icon" aria-hidden="true">↺</span>
                <span className="dev-reset-label">Reset limit</span>
              </button>
              {devOpen && (
                <div className="dev-popover" id="devPopover" role="dialog" aria-labelledby="devPopoverTitle">
                  <div className="dev-popover-head">
                    <span className="dev-popover-kicker" id="devPopoverTitle">Developer tools</span>
                    <button
                      type="button"
                      className="dev-popover-close"
                      aria-label="Close developer tools"
                      onClick={() => setDevOpen(false)}
                    >
                      <span aria-hidden="true">✕</span>
                    </button>
                  </div>
                  <p>These controls are local-development only and are not part of the product flow.</p>
                  <button
                    type="button"
                    className="btn ghost sm dev-reset-btn"
                    onClick={() => {
                      setDevOpen(false)
                      onResetSessions()
                      devTriggerRef.current?.focus()
                    }}
                  >
                    ↺ Reset daily sessions
                  </button>
                  <p className="dev-popover-note">Restores 5 of 5 sessions for today. History and favorites are untouched.</p>
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            className="fav-pill"
            onClick={onHistory}
            aria-label={`History, ${historyCount} ${historyCount === 1 ? 'discovery' : 'discoveries'}`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-7.7L3 7" />
              <path d="M3 3v4h4" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span className="fav-label-text">History</span>
            <span className="fav-count">{historyCount}</span>
          </button>
          <button
            type="button"
            className="fav-pill"
            onClick={onFavorites}
            aria-label={`Favorites, ${favCount} saved`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z" />
            </svg>
            <span className="fav-label-text">Favorites</span>
            <span className="fav-count">{favCount}</span>
          </button>
        </div>
      </div>
    </header>
  )
}
