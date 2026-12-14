import { useEffect, useRef } from 'react'
import type { QuizAnswers } from '../types'
import { moodIsValid } from '../quizLogic'
import { warmInterpretation } from '../discover'
import { useUI } from '../ui-context'
import { cn } from '../utils'
import CityStep from './quiz/CityStep'
import MoodStep from './quiz/MoodStep'
import IntentStep from './quiz/IntentStep'
import ReviewStep from './quiz/ReviewStep'

const STEP_TITLES = [
  'Where are you tonight?',
  "How's your head?",
  'What are we picking?',
  'Your vibe is locked in.',
]

interface FormScreenProps {
  answers: QuizAnswers
  onAnswers: (patch: Partial<QuizAnswers>) => void
  step: number
  onStep: (step: number) => void
  /** Revising an existing vibe: require Continue instead of auto-advancing. */
  editing: boolean
  onStartEditing: () => void
  /** Step 0 back, or the ✕ button — both leave the quiz. */
  onExit: () => void
  /** The Find button — wired to results in the next chunk. */
  onFind: () => void
}

export default function FormScreen({
  answers,
  onAnswers,
  step,
  onStep,
  editing,
  onStartEditing,
  onExit,
  onFind,
}: FormScreenProps) {
  const { announce } = useUI()
  const cardRef = useRef<HTMLDivElement>(null)
  const advanceTimerRef = useRef<number | null>(null)

  const isReady = step === 3

  const clearAdvance = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current)
      advanceTimerRef.current = null
    }
  }

  useEffect(() => clearAdvance, [])

  const goToStep = (target: number) => {
    clearAdvance()
    onStep(target)
    announce(
      target === 3
        ? 'Setup complete. Review your vibe.'
        : `Step ${target + 1} of 3. ${STEP_TITLES[target]}`,
    )
  }

  /** Presets and formats auto-advance after a short beat on a first run.
   *  When revising an existing vibe the user controls the pace with Continue. */
  const scheduleAdvance = (target: number) => {
    clearAdvance()
    if (editing) return
    advanceTimerRef.current = window.setTimeout(() => {
      advanceTimerRef.current = null
      goToStep(target)
    }, 360)
  }

  // Focus the active step's title on every step change (mirrors the prototype).
  useEffect(() => {
    const title = cardRef.current?.querySelector<HTMLElement>('.quiz-title')
    title?.focus({ preventScroll: true })
  }, [step])

  // Once a custom phrase is locked in (intent step onward), pre-warm the
  // server's interpretation cache so the find itself doesn't pay for it.
  useEffect(() => {
    if (step >= 2) warmInterpretation(answers)
  }, [step, answers])

  const handleBack = () => {
    clearAdvance()
    if (step <= 0) onExit()
    else goToStep(step - 1)
  }

  const handleNext = () => {
    if (step === 0) goToStep(1)
    else if (step === 1 && moodIsValid(answers)) goToStep(2)
    else if (
      step === 2 &&
      answers.intent &&
      (answers.intent !== 'music' || Boolean(answers.musicFormat))
    ) goToStep(3)
  }

  const handleSelectMood = (id: string) => {
    clearAdvance()
    onAnswers({ mood: id })
    if (id !== 'custom') scheduleAdvance(2)
  }

  const handleSelectIntent = (id: string) => {
    clearAdvance()
    onAnswers({ intent: id })
    if (id !== 'music') scheduleAdvance(3)
  }

  const handleSelectMusicFormat = (format: QuizAnswers['musicFormat']) => {
    clearAdvance()
    onAnswers({ musicFormat: format })
    scheduleAdvance(3)
  }

  const backLabel = step === 0 ? 'Back to the start' : 'Rewind to the previous question'

  return (
    <section className="screen form-screen" aria-label="Tell VibePick your vibe">
      <div className="quiz-wrap">
        <div className="quiz-top">
          <button
            type="button"
            className="quiz-back"
            aria-label={backLabel}
            title={backLabel}
            onClick={handleBack}
          >
            <span className="quiz-back-icon" aria-hidden="true">←</span>
            <span>{step === 0 ? 'Back' : 'Rewind'}</span>
          </button>
          <div className="quiz-progress-wrap">
            <div
              className="quiz-progress"
              role="progressbar"
              aria-label="Setup progress"
              aria-valuemin={1}
              aria-valuemax={3}
              aria-valuenow={isReady ? 3 : step + 1}
              aria-valuetext={isReady ? 'Setup complete' : `Step ${step + 1} of 3`}
            >
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={cn('quiz-seg', (isReady || i < step) && 'is-done', !isReady && i === step && 'is-current')}
                />
              ))}
            </div>
            <span className="quiz-count">{isReady ? 'Done' : `${step + 1} of 3`}</span>
          </div>
          <button type="button" className="quiz-exit" aria-label="Exit vibe setup" title="Exit setup" onClick={onExit}>
            <span aria-hidden="true">✕</span>
          </button>
        </div>

        <div className="quiz-card" id="quizCard" ref={cardRef}>
          {step === 0 && (
            <CityStep
              city={answers.city}
              onPickCity={(city) => onAnswers({ city })}
              onClearCity={() => onAnswers({ city: null })}
              onNext={handleNext}
            />
          )}
          {step === 1 && (
            <MoodStep
              answers={answers}
              editing={editing}
              onSelectMood={handleSelectMood}
              onCustomMoodChange={(text) => onAnswers({ customMood: text })}
              onNext={handleNext}
            />
          )}
          {step === 2 && (
            <IntentStep
              intent={answers.intent}
              musicFormat={answers.musicFormat}
              editing={editing}
              onSelectIntent={handleSelectIntent}
              onSelectMusicFormat={handleSelectMusicFormat}
              onNext={handleNext}
            />
          )}
          {step === 3 && (
            <ReviewStep
              answers={answers}
              onEditStep={(target) => {
                onStartEditing()
                goToStep(target)
              }}
              onFind={onFind}
            />
          )}
        </div>
      </div>
    </section>
  )
}
