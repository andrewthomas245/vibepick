import { useEffect, useRef } from 'react'
import type { QuizAnswers } from '../../types'
import { MOODS } from '../../data/catalog'
import { moodIsValid } from '../../quizLogic'

/** Frontend cap for the custom mood box; the backend sanitizer allows
    headroom above this (see backend/sanitize.js). */
const CUSTOM_MOOD_MAX = 80

interface MoodStepProps {
  answers: QuizAnswers
  /** Revising an existing vibe: preset moods wait for Continue. */
  editing: boolean
  onSelectMood: (id: string) => void
  onCustomMoodChange: (text: string) => void
  onNext: () => void
}

export default function MoodStep({ answers, editing, onSelectMood, onCustomMoodChange, onNext }: MoodStepProps) {
  const customRef = useRef<HTMLTextAreaElement>(null)
  const prevMood = useRef(answers.mood)

  // Focus the custom input when the custom mood is newly selected
  // (returning to this step later keeps focus on the step title).
  useEffect(() => {
    if (answers.mood === 'custom' && prevMood.current !== 'custom') {
      customRef.current?.focus()
    }
    prevMood.current = answers.mood
  }, [answers.mood])

  // Grow the textarea with its content so the whole phrase stays
  // visible while typing — no scrollbars, the input cap bounds it.
  useEffect(() => {
    const el = customRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [answers.customMood, answers.mood])

  const handleCustomKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter') return
    // Enter advances the quiz — no manual line breaks in a mood phrase.
    event.preventDefault()
    if (moodIsValid(answers)) onNext()
  }

  const select = (id: string) => {
    onSelectMood(id)
  }

  return (
    <section className="quiz-step" aria-labelledby="moodTitle">
      <span className="eyebrow">The mood</span>
      <h1 className="quiz-title" id="moodTitle" data-screen-title tabIndex={-1}>
        How's your head?
      </h1>
      <p className="quiz-sub">Pick whatever is closest. This shapes all five recommendations.</p>

      <div className="mood-grid" role="group" aria-label="Choose your mood">
        {MOODS.map((mood) => (
          <button
            key={mood.id}
            type="button"
            className="mood-card"
            aria-pressed={answers.mood === mood.id}
            onClick={() => select(mood.id)}
          >
            <span className="mood-icon" aria-hidden="true">{mood.icon}</span>
            <span className="mood-label">{mood.label}</span>
            <span className="mood-sub">{mood.sub}</span>
          </button>
        ))}
        <button
          type="button"
          className="mood-card custom"
          aria-pressed={answers.mood === 'custom'}
          onClick={() => select('custom')}
        >
          <span className="mood-icon" aria-hidden="true">✨</span>
          <span className="mood-label">Something else</span>
          <span className="mood-sub">Tell us in your own words</span>
        </button>
      </div>

      {editing && answers.mood !== 'custom' && moodIsValid(answers) && (
        <div className="quiz-actions">
          <button type="button" className="btn primary" onClick={onNext}>
            Continue <span className="arrow" aria-hidden="true">→</span>
          </button>
        </div>
      )}

      {answers.mood === 'custom' && (
        <div className="custom-mood">
          <label className="sr-only" htmlFor="customMoodInput">Describe your mood</label>
          <textarea
            ref={customRef}
            id="customMoodInput"
            rows={1}
            maxLength={CUSTOM_MOOD_MAX}
            autoComplete="off"
            spellCheck={false}
            placeholder="e.g. nostalgic, restless, in love with everything…"
            value={answers.customMood}
            onChange={(event) => onCustomMoodChange(event.target.value.slice(0, CUSTOM_MOOD_MAX))}
            onKeyDown={handleCustomKeyDown}
          />
          <div
            className={`char-count${CUSTOM_MOOD_MAX - answers.customMood.length <= 12 ? ' near' : ''}`}
            aria-hidden="true"
          >
            {answers.customMood.length} / {CUSTOM_MOOD_MAX}
          </div>
          <div className="quiz-actions">
            <button type="button" className="btn primary" disabled={!moodIsValid(answers)} onClick={onNext}>
              Continue <span className="arrow" aria-hidden="true">→</span>
            </button>
            <span className="quiz-fineprint">At least a couple of words.</span>
          </div>
        </div>
      )}
    </section>
  )
}
