import type { QuizAnswers } from '../../types'
import { canFind, citySummary, intentSummary, moodIsValid, moodObject } from '../../quizLogic'
import { formatResetShort, msUntilReset, sessionsRemaining } from '../../sessions'
import { ClockIcon } from '../icons'
import { cn } from '../../utils'

interface ReviewStepProps {
  answers: QuizAnswers
  onEditStep: (step: number) => void
  onFind: () => void
}

function reviewHint(answers: QuizAnswers, sessionsOut: boolean): string {
  if (sessionsOut) return `You’ve used all 5 sessions today — resets in ${formatResetShort(msUntilReset())}.`
  if (!answers.mood) return 'Pick a mood to continue.'
  if (answers.mood === 'custom' && !moodIsValid(answers)) return 'Type your mood to continue.'
  if (!answers.intent) return "Now choose what you're picking."
  if (answers.intent === 'music' && !answers.musicFormat) return 'Now choose a music format.'
  return '🔒 Ready — five verified picks, ranked for your mood.'
}

const EDIT_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
)

export default function ReviewStep({ answers, onEditStep, onFind }: ReviewStepProps) {
  const moodText = answers.mood === 'custom'
    ? (answers.customMood.trim() || 'Something else')
    : (moodObject(answers.mood)?.label ?? '')
  const intentText = intentSummary(answers)
  const ready = canFind(answers)
  const sessionsOut = sessionsRemaining() === 0

  return (
    <section className="quiz-step quiz-ready" aria-labelledby="readyTitle">
      <div className="ready-mark" aria-hidden="true">✦</div>
      <span className="eyebrow">All set</span>
      <h1 className="quiz-title" id="readyTitle" data-screen-title tabIndex={-1}>
        Your vibe is locked in.
      </h1>
      <p className="quiz-sub">Check it once, then we'll find five verified picks and rank them for you.</p>

      <ul className="ready-list">
        <li>
          <span>Where</span>
          <strong className={answers.city ? undefined : 'is-empty'}>
            {answers.city ? citySummary(answers) : 'Anywhere'}
          </strong>
          <button type="button" className="ready-edit" aria-label="Edit where" title="Edit where" onClick={() => onEditStep(0)}>
            {EDIT_ICON}
          </button>
        </li>
        <li>
          <span>Mood</span>
          <strong className={moodIsValid(answers) ? undefined : 'is-empty'}>
            {moodText || 'Not set'}
          </strong>
          <button type="button" className="ready-edit" aria-label="Edit mood" title="Edit mood" onClick={() => onEditStep(1)}>
            {EDIT_ICON}
          </button>
        </li>
        <li>
          <span>Picking</span>
          <strong className={answers.intent && !(answers.intent === 'music' && !answers.musicFormat) ? undefined : 'is-empty'}>
            {intentText || 'Not set'}
          </strong>
          <button type="button" className="ready-edit" aria-label="Edit what you're picking" title="Edit what you're picking" onClick={() => onEditStep(2)}>
            {EDIT_ICON}
          </button>
        </li>
      </ul>

      <button
        type="button"
        className={cn('btn', 'primary', 'wide', sessionsOut && 'is-spent')}
        disabled={!ready}
        onClick={onFind}
      >
        {sessionsOut ? (
          <>
            <ClockIcon /> <span>Daily limit reached</span>
          </>
        ) : (
          <>
            Find my 5 picks <span className="arrow" aria-hidden="true">→</span>
          </>
        )}
      </button>
      <p className="hint" role="status">{reviewHint(answers, sessionsOut)}</p>
    </section>
  )
}
