/* =====================================================================
   VibePick — discovery history (localStorage, prototype rules)

   One record per successful find: the answers snapshot plus all five
   picks, so the detail screen can re-render the shortlist with free
   rotate / make-top exactly as it was discovered.
   ===================================================================== */

import type { CatalogItem } from './data/catalog-items'
import type { CityOption } from './types'
import { musicMediumFromPicks } from './shortlist'
import { MOODS, INTENTS } from './data/catalog'

const HISTORY_KEY = 'vibepick-proto-history-v1'

export interface CitySnapshot {
  id: string
  city: string
  country: string
  emoji: string
  label: string
  temp: number | null
}

export interface HistoryRecord {
  id: string
  createdAt: string
  mood: string
  customMood: string
  intent: string
  musicFormat: string
  musicMedium: string
  city: CitySnapshot | null
  topId: string
  picks: CatalogItem[]
}

function makeDiscoveryId(): string {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return 'disc_' + window.crypto.randomUUID()
  }
  return 'disc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9)
}

export function snapshotCity(city: CityOption | null): CitySnapshot | null {
  if (!city || typeof city !== 'object' || typeof city.city !== 'string') return null
  return {
    id: typeof city.id === 'string' ? city.id : '',
    city: city.city,
    country: typeof city.country === 'string' ? city.country : '',
    emoji: typeof city.emoji === 'string' ? city.emoji : '📍',
    label: typeof city.label === 'string' ? city.label : '',
    temp: city.temp == null || !Number.isFinite(Number(city.temp)) ? null : Number(city.temp),
  }
}

function safeColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  return /^#[0-9a-f]{3,8}$/i.test(trimmed) ? trimmed : fallback
}

/** Defensive parse of one stored pick (mirrors the prototype's sanitizer). */
function sanitizePick(pick: unknown): CatalogItem | null {
  if (!pick || typeof pick !== 'object') return null
  const source = pick as Record<string, unknown>
  if (typeof source.id !== 'string' || !source.id) return null
  if (typeof source.title !== 'string' || !source.title) return null
  if (typeof source.medium !== 'string' || !['movie', 'tv', 'book', 'album', 'song', 'podcast'].includes(source.medium)) return null

  const year = Number(source.year)
  const rating = Number(source.rating)

  return {
    id: source.id,
    title: source.title,
    medium: source.medium,
    year: Number.isFinite(year) ? year : 0,
    meta: typeof source.meta === 'string' ? source.meta : '',
    rating: Number.isFinite(rating) ? rating : 0,
    emoji: typeof source.emoji === 'string' ? source.emoji : '✦',
    p1: safeColor(source.p1, '#3a3550'),
    p2: safeColor(source.p2, '#12101a'),
    vibes: Array.isArray(source.vibes) ? source.vibes.filter((vibe) => typeof vibe === 'string') : [],
    tagline: typeof source.tagline === 'string'
      ? source.tagline
      : typeof source.why === 'string' ? source.why : '',
    blurb: typeof source.blurb === 'string' ? source.blurb : '',
    image: typeof source.image === 'string' ? source.image : undefined,
    artist: typeof source.artist === 'string' ? source.artist : '',
    genre: typeof source.genre === 'string' ? source.genre : '',
    show: typeof source.show === 'string' ? source.show : '',
    creator: typeof source.creator === 'string' ? source.creator : '',
    category: typeof source.category === 'string' ? source.category : '',
    duration: typeof source.duration === 'string' ? source.duration : '',
  } as CatalogItem
}

function sanitizeHistoryRecord(record: unknown): HistoryRecord | null {
  if (!record || typeof record !== 'object') return null
  const source = record as Record<string, unknown>
  if (typeof source.id !== 'string' || !source.id) return null

  const created = new Date(String(source.createdAt))
  if (Number.isNaN(created.getTime())) return null

  const mood = typeof source.mood === 'string' ? source.mood.trim() : ''
  const intent = typeof source.intent === 'string' ? source.intent.trim() : ''
  if (!mood || !intent) return null

  const picks = Array.isArray(source.picks)
    ? source.picks.map(sanitizePick).filter((pick): pick is CatalogItem => pick !== null)
    : []
  if (picks.length !== 5) return null

  const topId = typeof source.topId === 'string' && picks.some((pick) => pick.id === source.topId)
    ? source.topId
    : picks[0].id

  const formatRaw = typeof source.musicFormat === 'string' ? source.musicFormat : ''
  const musicFormat = formatRaw === 'album' || formatRaw === 'song' || formatRaw === 'any' ? formatRaw : ''
  let musicMedium = source.musicMedium === 'album' || source.musicMedium === 'song' ? String(source.musicMedium) : ''
  if (!musicMedium) musicMedium = musicMediumFromPicks(picks)

  return {
    id: source.id,
    createdAt: created.toISOString(),
    mood,
    customMood: typeof source.customMood === 'string' ? source.customMood : '',
    intent,
    musicFormat,
    musicMedium,
    city: snapshotCity((source.city ?? null) as CityOption | null),
    topId,
    picks,
  }
}

export function loadHistory(): HistoryRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(sanitizeHistoryRecord)
      .filter((record): record is HistoryRecord => record !== null)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  } catch {
    return []
  }
}

export function persistHistory(history: HistoryRecord[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history))
  } catch {
    /* history still works in memory if storage is unavailable */
  }
}

export interface HistoryPrefs {
  mood: { emoji: string; label: string }
  intent: { emoji: string; label: string }
}

export function historyDateParts(iso: string): { date: string; time: string } {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return { date: 'Unknown date', time: '' }
  try {
    return {
      date: new Intl.DateTimeFormat(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(date),
      time: new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date),
    }
  } catch {
    return {
      date: date.toLocaleDateString(),
      time: date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    }
  }
}

/** Short calendar date for compact detail headers ("14 Dec 2026"). */
export function historyDateCompact(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Unknown date'
  try {
    return new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date)
  } catch {
    return date.toLocaleDateString()
  }
}

export function historyDayKey(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'unknown'
  return date.getFullYear() + '-' +
    String(date.getMonth() + 1).padStart(2, '0') + '-' +
    String(date.getDate()).padStart(2, '0')
}

export function historyMoodMeta(record: HistoryRecord): { emoji: string; label: string } {
  if (record.mood === 'custom') {
    return { emoji: '✨', label: record.customMood || 'Something else' }
  }
  const mood = MOODS.find((item) => item.id === record.mood)
  if (mood) return { emoji: mood.icon, label: mood.label }
  return { emoji: '🎭', label: record.mood || 'Mood not recorded' }
}

export function historyIntentMeta(record: HistoryRecord): { emoji: string; label: string } {
  const intent = INTENTS.find((item) => item.id === record.intent)
  if (intent) {
    let label = intent.short || intent.label
    if (record.intent === 'music') {
      const medium = record.musicMedium ||
        (record.musicFormat === 'album' || record.musicFormat === 'song' ? record.musicFormat : '')
      if (medium === 'album') label = 'Music · Albums'
      else if (medium === 'song') label = 'Music · Songs'
    }
    return { emoji: intent.icon, label }
  }
  return { emoji: '🎲', label: record.intent || 'Activity not recorded' }
}

export function historyCityLabel(city: CitySnapshot | null): string {
  if (!city || !city.city) return ''
  return `${city.emoji || '📍'} ${city.city}${city.temp != null ? ' · ' + city.temp + '°' : ''}`
}

export function makeDiscoveryRecord(
  picks: CatalogItem[],
  prefs: { mood: string; customMood: string; intent: string; musicFormat: string; city: CitySnapshot | null },
  topId: string,
): HistoryRecord {
  return {
    id: makeDiscoveryId(),
    createdAt: new Date().toISOString(),
    mood: prefs.mood || '',
    customMood: prefs.customMood || '',
    intent: prefs.intent || '',
    musicFormat: prefs.intent === 'music' ? (prefs.musicFormat || '') : '',
    musicMedium: musicMediumFromPicks(picks),
    city: prefs.city,
    topId: typeof topId === 'string' ? topId : '',
    picks: picks.map((pick) => ({ ...pick })),
  }
}
