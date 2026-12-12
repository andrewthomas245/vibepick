/* =====================================================================
   VibePick — mock shortlist engine (ported 1:1 from the prototype)

   Rules preserved:
   - exactly five unique picks;
   - the first pick of a fresh build is the best mood match and stays
     the top pick (never re-randomised);
   - a surprise shortlist commits to ONE music medium up front, so an
     album and a song never appear together;
   - rotate / make-top are free, client-only re-orderings of the five.
   ===================================================================== */

import { CATALOG } from './data/catalog-items'
import type { CatalogItem, Medium } from './data/catalog-items'
import type { QuizAnswers } from './types'

/** Unbiased random integer in [0, max). */
export function randomInt(max: number): number {
  if (max <= 0) return 0
  if (!(window.crypto && window.crypto.getRandomValues)) return Math.floor(Math.random() * max)
  const buf = new Uint32Array(1)
  const limit = Math.floor(4294967296 / max) * max
  let value = 0
  do {
    window.crypto.getRandomValues(buf)
    value = buf[0]
  } while (value >= limit)
  return value % max
}

/** Fisher-Yates on a copy. */
export function shuffle<T>(list: T[]): T[] {
  const copy = list.slice()
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1)
    const tmp = copy[i]
    copy[i] = copy[j]
    copy[j] = tmp
  }
  return copy
}

/** 'any' resolves to album or song once, so the shortlist never mixes. */
export function resolvedMusicMedium(answers: QuizAnswers): 'album' | 'song' {
  if (answers.musicFormat === 'album') return 'album'
  if (answers.musicFormat === 'song') return 'song'
  return randomInt(2) === 0 ? 'album' : 'song'
}

/** Which mediums the five picks come from, and in what seed order. */
export function shortlistMediumPlan(answers: QuizAnswers): Medium[] {
  if (answers.intent === 'surprise') {
    // Mixed shortlists choose one music format up front, so an album and a
    // song can never appear together. The spread itself stays flexible
    // (2 to 5 different mediums).
    const music = randomInt(2) === 0 ? 'album' : 'song'
    const pool = shuffle<Medium>(['movie', 'tv', 'book', 'podcast', music])
    const count = 2 + randomInt(4)
    return pool.slice(0, Math.min(count, pool.length))
  }
  if (answers.intent === 'music') return [resolvedMusicMedium(answers)]
  return answers.intent === 'movie' || answers.intent === 'tv'
    || answers.intent === 'book' || answers.intent === 'podcast'
    ? [answers.intent]
    : []
}

/**
 * Build a fresh ranked five. `excludeIds` (the previous five on a
 * "Draw again") is avoided unless a medium runs short, matching the
 * prototype's fallback to the full pool.
 */
export function buildShortlist(answers: QuizAnswers, excludeIds: string[]): CatalogItem[] {
  const mediums = shortlistMediumPlan(answers)
  if (!mediums.length) return []

  const excluded = new Set(excludeIds)
  const moodId = answers.mood
  const queues: Partial<Record<Medium, CatalogItem[]>> = {}

  mediums.forEach((medium) => {
    const all: CatalogItem[] = CATALOG[medium] || []
    const fresh = all.filter((item) => !excluded.has(item.id))
    const pool = fresh.length >= 5 ? fresh : all
    // A custom mood matches nothing: everything comes from the plain shuffle.
    const matched = pool.filter((item) => moodId != null && moodId !== 'custom' && item.vibes.includes(moodId))
    const matchedIds = new Set(matched.map((item) => item.id))
    const rest = pool.filter((item) => !matchedIds.has(item.id))
    queues[medium] = shuffle(matched).concat(shuffle(rest))
  })

  const picks: CatalogItem[] = []
  const chosen = new Set<string>()

  const take = (medium: Medium) => {
    const queue = queues[medium]
    if (!queue) return
    while (queue.length) {
      const next = queue.shift()
      if (next && !chosen.has(next.id)) {
        chosen.add(next.id)
        picks.push(next)
        return
      }
    }
  }

  // Seed one pick from every planned medium, then fill the remaining slots
  // at random from those same mediums so the mix stays uneven.
  mediums.forEach((medium) => take(medium))

  let guard = 0
  while (picks.length < 5 && guard < 40) {
    guard += 1
    const available = mediums.filter((medium) => queues[medium] && queues[medium]!.length)
    if (!available.length) break
    take(available[randomInt(available.length)])
  }

  // Safety net: keep the plan's medium set (never mix albums and songs in
  // one surprise shortlist) and still return exactly five unique picks.
  let added = true
  while (picks.length < 5 && added) {
    added = false
    mediums.forEach((medium) => {
      if (picks.length >= 5) return
      const candidate = (CATALOG[medium] || []).find((item) => !chosen.has(item.id))
      if (candidate) {
        chosen.add(candidate.id)
        picks.push(candidate)
        added = true
      }
    })
  }

  // Keep the build order: the first pick is the best mood match, and the
  // rest follow as alternatives. That order is the shortlist's ranking.
  return picks.slice(0, 5)
}

export function topItem(picks: CatalogItem[], topId: string | null): CatalogItem | null {
  return picks.find((item) => item.id === topId) || picks[0] || null
}

export function musicMediumFromPicks(picks: CatalogItem[]): 'album' | 'song' | '' {
  if (picks.some((item) => item.medium === 'album')) return 'album'
  if (picks.some((item) => item.medium === 'song')) return 'song'
  return ''
}

/** Books/albums/songs/podcasts are rated out of 5; movies and TV out of 10. */
export function ratingText(item: CatalogItem): string {
  const fivePoint =
    item.medium === 'book' || item.medium === 'album' ||
    item.medium === 'song' || item.medium === 'podcast'
  return `${item.rating.toFixed(1)} / ${fivePoint ? '5' : '10'}`
}
