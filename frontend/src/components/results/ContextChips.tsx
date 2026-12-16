import type { QuizAnswers } from '../../types'
import type { CatalogItem } from '../../data/catalog-items'
import { intentObject, moodEmoji, moodLabel } from '../../quizLogic'
import { musicMediumFromPicks } from '../../shortlist'

interface ContextChipsProps {
  answers: QuizAnswers
  picks: CatalogItem[]
  /** Hide the verified chip while there are no picks (loading/error). */
  showVerified?: boolean
}

export default function ContextChips({ answers, picks, showVerified = true }: ContextChipsProps) {
  const intent = intentObject(answers.intent)

  let intentLabel = intent?.short ?? ''
  if (answers.intent === 'music') {
    const format = answers.musicFormat === 'album' || answers.musicFormat === 'song'
      ? answers.musicFormat
      : musicMediumFromPicks(picks)
    if (format === 'album') intentLabel = 'Music · Albums'
    else if (format === 'song') intentLabel = 'Music · Songs'
    else intentLabel = 'Music'
  }

  const count = picks.length || 5

  return (
    <div className="context-chips">
      {answers.city && (
        <span className="chip">
          {answers.city.emoji} {answers.city.city}
          {answers.city.temp != null && answers.city.label ? ` · ${answers.city.temp}°` : ''}
        </span>
      )}
      {answers.mood && (
        <span className="chip">
          {moodEmoji(answers)} {moodLabel(answers)}
        </span>
      )}
      {intent && (
        <span className="chip">
          {intent.icon} {intentLabel}
        </span>
      )}
      {showVerified && <span className="chip chip-verified">✓ {count} verified</span>}
    </div>
  )
}
