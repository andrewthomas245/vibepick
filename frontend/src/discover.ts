/* =====================================================================
   VibePick — client side of the real discovery engine.

   Asks the backend to run a mood-driven search. The engine returns
   five ranked items already carrying real artwork, so no per-card
   lookups are needed. Failures come back as a typed error result with
   exact user-facing copy; the caller shows the message and does NOT
   consume a daily discovery.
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
  tagline: string
  blurb: string
  image: string | null
  vibes: string[]
  emoji: string
  p1: string
  p2: string
}

interface EngineErrorResponse {
  source?: string
  picks?: EnginePickResponse[]
  error?: { code?: string; message?: string }
}

export interface DiscoveryFailure {
  ok: false
  code: string
  message: string
}

export type DiscoveryResult =
  | { ok: true; picks: CatalogItem[] }
  | DiscoveryFailure

const ERROR_MESSAGES: Record<string, string> = {
  llm_unavailable: 'Our recommendation engine is temporarily unavailable.',
  llm_rate_limit: "We've reached our recommendation limit. Please try again later.",
  llm_auth: 'Something went wrong. Please try again later.',
  llm_timeout: 'Your request timed out. Please try again.',
  llm_invalid_response: "We couldn't generate recommendations this time.",
  catalog_unavailable: 'Our recommendation catalogue is temporarily unavailable. Please try again later.',
  insufficient_verified: "We couldn't generate recommendations this time.",
  invalid_request: 'Something went wrong. Please try again later.',
  server_error: 'Something went wrong. Please try again later.',
}

export function discoveryErrorMessage(code?: string | null): string {
  return (code && ERROR_MESSAGES[code]) || ERROR_MESSAGES.server_error
}

function failure(code: string): DiscoveryFailure {
  return { ok: false, code, message: discoveryErrorMessage(code) }
}

export async function discoverFromEngine(
  answers: QuizAnswers,
  excludeIds: string[],
): Promise<DiscoveryResult> {
  // Every intent except none: all five mediums + surprise mixes run on
  // the engine now.
  if (answers.intent !== 'movie' && answers.intent !== 'tv' && answers.intent !== 'book' &&
      answers.intent !== 'music' && answers.intent !== 'podcast' &&
      answers.intent !== 'surprise') return failure('invalid_request')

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
    let data: EngineErrorResponse | null = null
    try {
      data = (await response.json()) as EngineErrorResponse
    } catch {
      data = null
    }
    if (!response.ok) {
      return failure(data?.error?.code || 'server_error')
    }
    if (data?.source === 'error') {
      return failure(data.error?.code || 'server_error')
    }
    if (data?.source !== 'engine' || !Array.isArray(data.picks) || data.picks.length !== 5) {
      return failure('insufficient_verified')
    }

    return {
      ok: true,
      picks: data.picks.map((pick) => ({
        id: pick.id,
        title: pick.title,
        medium: pick.medium,
        year: pick.year ?? 0,
        meta: pick.meta,
        rating: pick.rating,
        tagline: pick.tagline,
        blurb: pick.blurb,
        image: pick.image ?? undefined,
        vibes: pick.vibes,
        emoji: pick.emoji,
        p1: pick.p1,
        p2: pick.p2,
      } as CatalogItem)),
    }
  } catch {
    // Backend unreachable / network failure: same user-facing state as
    // an unavailable recommendation engine, and no quota is consumed.
    return failure('llm_unavailable')
  }
}
