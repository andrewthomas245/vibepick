import { useState } from 'react'

/** Dismissal is per-device (localStorage), matching the app's key style. */
const HINT_KEY = 'vibepick-proto-ios-hint-v1'

/**
 * True on an iPhone/iPad browsing in Safari (NOT already installed).
 * iPadOS 13+ reports a desktop Mac UA, so touch points disambiguate.
 */
function isIosInBrowser(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const isIos = /iphone|ipad|ipod/i.test(ua) ||
    (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
  if (!isIos) return false
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  return !standalone
}

/** One-time check at mount: iPhone/iPad in Safari, not yet installed,
    and not previously dismissed on this device. Dev builds can force
    the banner with ?show-ios-hint (stripped from production). */
function shouldShowHint(): boolean {
  const devForce = import.meta.env.DEV &&
    new URLSearchParams(window.location.search).has('show-ios-hint')
  if (!isIosInBrowser() && !devForce) return false
  try {
    return !localStorage.getItem(HINT_KEY)
  } catch {
    return true /* storage unavailable — still show the hint */
  }
}

export default function IosInstallHint() {
  const [show, setShow] = useState(shouldShowHint)

  if (!show) return null

  const dismiss = () => {
    setShow(false)
    try {
      localStorage.setItem(HINT_KEY, '1')
    } catch {
      /* best-effort dismissal */
    }
  }

  return (
    <div className="ios-hint" role="note" aria-label="Install VibePick on your iPhone">
      <span className="ios-hint-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 15V3" />
          <path d="M8 7l4-4 4 4" />
          <path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6" />
        </svg>
      </span>
      <span className="ios-hint-copy">
        <strong>Add VibePick to your Home Screen</strong>
        <span>In Safari: tap the Share button, then “Add to Home Screen.”</span>
      </span>
      <button type="button" className="ios-hint-close" aria-label="Dismiss install hint" onClick={dismiss}>
        <span aria-hidden="true">✕</span>
      </button>
    </div>
  )
}
