/* =====================================================================
   VibePick — music preview autoplay preference

   A single localStorage-backed switch, shared by the top bar toggle and
   the featured-card player. Defaults to off; when on, a featured song's
   30-second Apple preview starts automatically after a find, a rotate,
   or promoting another song to the top pick.
   ===================================================================== */

import { useSyncExternalStore } from 'react'

const AUTOPLAY_KEY = 'vibepick-proto-autoplay-v1'

const listeners = new Set<() => void>()
let enabled: boolean | null = null

function readAutoplay(): boolean {
  try {
    return localStorage.getItem(AUTOPLAY_KEY) === '1'
  } catch {
    return false
  }
}

export function isAutoplayEnabled(): boolean {
  if (enabled === null) enabled = readAutoplay()
  return enabled
}

export function setAutoplayEnabled(next: boolean): void {
  enabled = next
  try {
    if (next) localStorage.setItem(AUTOPLAY_KEY, '1')
    else localStorage.removeItem(AUTOPLAY_KEY)
  } catch {
    /* in-memory only */
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useAutoplay(): boolean {
  return useSyncExternalStore(subscribe, isAutoplayEnabled, () => false)
}
