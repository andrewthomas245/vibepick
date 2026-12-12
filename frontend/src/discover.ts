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
  // Movie/TV/book intents use the engine so far; music/podcast/surprise
  // stay on the curated list until their chunks land.
  if (answers.intent !== 'movie' && answers.intent !== 'tv' && answers.intent !== 'book') return null

  try {
    const params = new URLSearchParams({
      intent: answers.intent,
      mood: answers.mood ?? '',
      custom: answers.mood === 'custom' ? answers.customMood.trim() : '',
      weather: answers.city?.label ?? '',
    })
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
