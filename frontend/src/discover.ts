/* =====================================================================
   VibePick — client side of the real discovery engine.

   Asks the backend to run a mood-driven search (TMDB for movies/TV so
   far). The engine returns five ranked items already carrying real
   artwork, so no per-card lookups are needed. If the backend can't
   handle the intent yet — or anything fails — this resolves to null
   and the app falls back to the curated mock engine, which consumes
   no session on a failed generation.
   ===================================================================== */

import type { CatalogItem } from './data/catalog-items'
import type { QuizAnswers } from './types'
import { resolvedMusicMedium } from './shortlist'

interface EnginePickResponse {
  id: string
  title: string
  medium: string
  year: number | null
  meta: string
  rating: number
  why: string
  blurb: string
  image: string | null
  vibes: string[]
  emoji: string
  p1: string
  p2: string
}

export async function discoverFromEngine(
  answers: QuizAnswers,
  excludeIds: string[],
): Promise<CatalogItem[] | null> {
  // Every intent except none: all five mediums + surprise mixes run on
  // the engine now.
  if (answers.intent !== 'movie' && answers.intent !== 'tv' && answers.intent !== 'book' &&
      answers.intent !== 'music' && answers.intent !== 'podcast' &&
      answers.intent !== 'surprise') return null

  try {
    const params = new URLSearchParams({
      intent: answers.intent,
      mood: answers.mood ?? '',
      custom: answers.mood === 'custom' ? answers.customMood.trim() : '',
      // Normalized weather key ("rain") when live conditions are known;
      // the label is a legacy fallback the backend also normalizes.
      weather: answers.city ? (answers.city.weatherKey || answers.city.label || '') : '',
    })
    // Music resolves to one medium per draw — albums or songs, never
    // mixed, mirroring the curated engine's rule.
    if (answers.intent === 'music') params.set('format', resolvedMusicMedium(answers))
    if (excludeIds.length) params.set('exclude', excludeIds.join(','))

    const response = await fetch(`/api/discover?${params}`)
    if (!response.ok) return null
    const data = (await response.json()) as { source?: string; picks?: EnginePickResponse[] }
    if (data.source !== 'engine' || !Array.isArray(data.picks) || data.picks.length !== 5) return null

    return data.picks.map((pick) => ({
      id: pick.id,
      title: pick.title,
      medium: pick.medium,
      year: pick.year ?? 0,
      meta: pick.meta,
      rating: pick.rating,
      why: pick.why,
      blurb: pick.blurb,
      image: pick.image ?? undefined,
      vibes: pick.vibes,
      emoji: pick.emoji,
      p1: pick.p1,
      p2: pick.p2,
    } as CatalogItem))
  } catch {
    return null
  }
}

/**
 * Fire-and-forget: warms the server's interpretation cache for a custom
 * phrase while the user is still picking an intent / reading the review.
 * Costs nothing if the phrase changes later (cache is keyed per phrase).
 */
export function warmInterpretation(answers: QuizAnswers): void {
  const phrase = answers.mood === 'custom' ? answers.customMood.trim() : ''
  if (!phrase) return
  const params = new URLSearchParams({ custom: phrase })
  fetch(`/api/interpret?${params}`).catch(() => { /* best-effort warm */ })
}
