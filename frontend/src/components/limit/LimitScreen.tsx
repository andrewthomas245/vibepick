import { useEffect, useRef, useState } from 'react'
import { formatResetClock, msUntilReset, todayKey } from '../../sessions'
import { cn } from '../../utils'

interface LimitScreenProps {
  /** True when the daily allowance is spent; false after a midnight reset. */
  out: boolean
  hasPicks: boolean
  onHistory: () => void
  onHome: () => void
  onPicks: () => void
  /** Fired by the live ticker when the local day flips while viewing. */
  onDayReset: () => void
}

const HISTORY_ICON = (
  <svg className="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 12a9 9 0 1 0 3-7.7L3 7" />
    <path d="M3 3v4h4" />
    <path d="M12 7v5l3 2" />
  </svg>
)

export default function LimitScreen({ out, hasPicks, onHistory, onHome, onPicks, onDayReset }: LimitScreenProps) {
  const [countdown, setCountdown] = useState(() => formatResetClock(msUntilReset()))
  const dayRef = useRef(todayKey())

  // Live countdown to local midnight; when the day flips while viewing,
  // re-read the (now reset) allowance and switch to the "new day" state.
  useEffect(() => {
    const ticker = window.setInterval(() => {
      setCountdown(formatResetClock(msUntilReset()))
      if (todayKey() !== dayRef.current) {
        dayRef.current = todayKey()
        onDayReset()
      }
    }, 1000)
    return () => window.clearInterval(ticker)
  }, [onDayReset])

  return (
    <section className="screen limit-screen" aria-label="Daily session limit reached">
      <div className="limit-card">
        <div className="limit-art" aria-hidden="true">
          <div className="limit-orb">
            <span className="limit-orbit orbit-a" />
            <span className="limit-orbit orbit-b" />
            <span className="limit-moon">🌙</span>
            <span className="limit-star star-a">✦</span>
            <span className="limit-star star-b">✦</span>
            <span className="limit-star star-c">✧</span>
          </div>
        </div>

        <span className="eyebrow" id="limitEyebrow">
          {out ? 'Daily limit reached' : 'A new day is here'}
        </span>
        <h1 className="limit-title" id="limitTitle" data-screen-title tabIndex={-1}>
          {out ? 'You’ve explored enough for today!' : 'Five free picks are ready!'}
        </h1>
        <p className="limit-sub" id="limitSub">
          {out
            ? 'Your next discovery is just around the corner. In the meantime, revisit your History to have fun with the picks you’ve already found.'
            : 'Your daily sessions have reset. Head home and find something new.'}
        </p>

        <div className="reset-card">
          <span className="reset-clock" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
          </span>
          <div className="reset-copy">
            <span className="reset-label" id="resetLabel">
              {out ? 'Sessions reset in' : 'Next reset in'}
            </span>
            <strong className="reset-time" id="resetCountdown" role="timer" aria-live="off">{countdown}</strong>
            <span className="reset-note" id="resetNote">
              {out ? 'Five fresh picks at local midnight.' : 'Another five free picks tomorrow.'}
            </span>
          </div>
        </div>

        <div className="limit-actions">
          {/* When the limit is spent, History is the main escape hatch. After
              a reset, returning home becomes the primary action again. */}
          <button
            type="button"
            className={cn('btn', out ? 'primary' : 'ghost', out && 'lg')}
            onClick={onHistory}
          >
            {HISTORY_ICON} Explore your History
          </button>
          <button
            type="button"
            className={cn('btn', out ? 'ghost' : 'primary', !out && 'lg')}
            onClick={onHome}
          >
            Back to Home
          </button>
          {hasPicks && (
            <button type="button" className="btn ghost" onClick={onPicks}>
              Keep browsing your five
            </button>
          )}
        </div>
        <p className="limit-history-note">
          History is always free — reopen a discovery, rotate the top pick, and save favorites.
        </p>
      </div>
    </section>
  )
}
