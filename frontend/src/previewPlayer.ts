/* =====================================================================
   VibePick - one shared preview player

   Only one preview may play at a time, across every card and screen, so
   the audio element lives at module scope instead of inside a component.
   Components subscribe with useSyncExternalStore; starting a new clip
   replaces the previous one, and navigation calls stopPreview().

   The source is Apple's 30-second iTunes preview (see /api/listen).
   Spotify's own preview URLs were removed for new apps in Nov 2024.
   ===================================================================== */

import { useSyncExternalStore } from 'react'

export type PreviewStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error'

export interface PreviewSnapshot {
  activeId: string | null
  status: PreviewStatus
  /** Seconds elapsed in the current clip. */
  progress: number
  /** Clip length in seconds; 0 until metadata arrives. */
  duration: number
}

const listeners = new Set<() => void>()
let state: PreviewSnapshot = {
  activeId: null,
  status: 'idle',
  progress: 0,
  duration: 0,
}
let audio: HTMLAudioElement | null = null

function emit() {
  for (const listener of listeners) listener()
}

function update(partial: Partial<PreviewSnapshot>) {
  state = { ...state, ...partial }
  emit()
}

function ensureAudio(): HTMLAudioElement {
  if (audio) return audio

  const element = new Audio()
  element.preload = 'metadata'

  element.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(element.duration) && element.duration > 0) {
      update({ duration: element.duration })
    }
  })

  element.addEventListener('timeupdate', () => {
    // Ignore late events from a clip that was already replaced.
    if (audio === element) update({ progress: element.currentTime })
  })

  element.addEventListener('ended', () => {
    if (audio === element) {
      update({ activeId: null, status: 'idle', progress: 0 })
    }
  })

  element.addEventListener('error', () => {
    if (audio === element && state.activeId) update({ status: 'error' })
  })

  audio = element
  return element
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getSnapshot(): PreviewSnapshot {
  return state
}

function playError(error: unknown) {
  return Boolean(error && typeof error === 'object' && 'name' in error && error.name === 'NotAllowedError')
}

function startClip(id: string, url: string) {
  const element = ensureAudio()
  element.pause()
  element.src = url
  element.currentTime = 0
  update({ activeId: id, status: 'loading', progress: 0, duration: 0 })

  element
    .play()
    .then(() => {
      if (state.activeId === id) update({ status: 'playing' })
    })
    .catch((error: unknown) => {
      if (state.activeId !== id) return
      // An autoplay attempt blocked by the browser is not a broken clip —
      // drop back to idle so the manual play button still works.
      if (playError(error)) update({ activeId: null, status: 'idle', progress: 0, duration: 0 })
      else update({ status: 'error' })
    })
}

/**
 * Play / pause / restart the preview for one item.
 * Clicking a different card stops the previous clip and starts this one.
 */
export function togglePreview(id: string, url: string) {
  const element = ensureAudio()
  const isCurrent = state.activeId === id

  if (isCurrent && state.status === 'playing') {
    element.pause()
    update({ status: 'paused' })
    return
  }

  if (isCurrent && state.status === 'paused' && element.src) {
    update({ status: 'loading' })
    element
      .play()
      .then(() => {
        if (state.activeId === id) update({ status: 'playing' })
      })
      .catch(() => {
        if (state.activeId === id) update({ status: 'error' })
      })
    return
  }

  startClip(id, url)
}

/**
 * Start the preview for a featured item. Unlike togglePreview this never
 * pauses an already-playing clip — it is for autoplay triggers (find,
 * rotate, make top pick). A clip that is already playing/loading for the
 * same item is left alone.
 */
export function playPreview(id: string, url: string) {
  if (state.activeId === id && (state.status === 'playing' || state.status === 'loading')) return
  startClip(id, url)
}

/** Stops and rewinds whatever is playing. Safe to call from anywhere. */
export function stopPreview() {
  if (!audio) return
  audio.pause()
  try {
    audio.currentTime = 0
  } catch {
    /* not seekable yet - harmless */
  }
  if (state.activeId !== null || state.status !== 'idle') {
    update({ activeId: null, status: 'idle', progress: 0, duration: 0 })
  }
}

export function usePreviewPlayer(): PreviewSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
