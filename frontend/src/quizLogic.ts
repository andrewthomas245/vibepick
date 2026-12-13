/* =====================================================================
   VibePick — quiz logic (pure helpers)
   ===================================================================== */

import { INTENTS, MOODS } from './data/catalog'
import type { MoodPreset, IntentOption } from './data/catalog'
import type { MusicFormat, QuizAnswers } from './types'

export function reduceMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function moodObject(mood: string | null): MoodPreset | null {
  return MOODS.find((m) => m.id === mood) ?? null
}

export function intentObject(intent: string | null): IntentOption | null {
  return INTENTS.find((i) => i.id === intent) ?? null
}

export function moodLabel(answers: QuizAnswers): string {
  if (answers.mood === 'custom') return answers.customMood.trim() || 'Something else'
  return moodObject(answers.mood)?.label ?? ''
}

export function moodEmoji(answers: QuizAnswers): string {
  if (answers.mood === 'custom') return '✨'
  return moodObject(answers.mood)?.icon ?? ''
}

export function moodIsValid(answers: QuizAnswers): boolean {
  return Boolean(answers.mood) && (answers.mood !== 'custom' || answers.customMood.trim().length > 1)
}

export function canFind(answers: QuizAnswers): boolean {
  const musicReady = answers.intent !== 'music' || Boolean(answers.musicFormat)
  return moodIsValid(answers) && Boolean(answers.intent) && musicReady
}

export function musicFormatLabel(format: MusicFormat | string | null): string {
  if (format === 'album') return 'Albums'
  if (format === 'song') return 'Songs'
  if (format === 'any') return 'Surprise'
  return ''
}

/** "Ho Chi Minh City · 24° Rainy" for the review summary. */
export function citySummary(answers: QuizAnswers): string {
  const { city } = answers
  if (!city) return ''
  const weather = city.temp != null && city.label ? ` · ${city.temp}° ${city.label}` : ''
  return `${city.city}${weather}`
}

/** "Music · Albums" for the review summary. */
export function intentSummary(answers: QuizAnswers): string {
  const intent = intentObject(answers.intent)
  if (!intent) return ''
  if (answers.intent === 'music' && answers.musicFormat) {
    return `${intent.short} · ${musicFormatLabel(answers.musicFormat)}`
  }
  return intent.short
}
