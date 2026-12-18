import type { MusicFormat, QuizAnswers } from '../../types'
import { INTENTS } from '../../data/catalog'

interface IntentStepProps {
  intent: QuizAnswers['intent']
  musicFormat: MusicFormat | null
  /** Revising an existing vibe: wait for Continue instead of auto-advancing. */
  editing: boolean
  onSelectIntent: (id: string) => void
  onSelectMusicFormat: (format: MusicFormat) => void
  onNext: () => void
}

const MUSIC_FORMATS: Array<{ id: MusicFormat; icon: string; label: string }> = [
  { id: 'album', icon: '💿', label: 'Albums' },
  { id: 'song', icon: '🎵', label: 'Songs' },
  { id: 'any', icon: '🎲', label: 'Surprise me' },
]

export default function IntentStep({ intent, musicFormat, editing, onSelectIntent, onSelectMusicFormat, onNext }: IntentStepProps) {
  // A returning edit already has a valid answer, so offer Continue instead of
  // making the user re-click the selected card just to trigger auto-advance.
  const canContinue = Boolean(intent) && (intent !== 'music' || Boolean(musicFormat))

  return (
    <section className="quiz-step" aria-labelledby="intentTitle">
      <h1 className="quiz-title" id="intentTitle" data-screen-title tabIndex={-1}>
        What are we picking?
      </h1>

      <div className="intent-grid" role="group" aria-label="Choose what you want to pick">
        {INTENTS.map((option) => (
          <button
            key={option.id}
            type="button"
            className="intent-card"
            aria-pressed={intent === option.id}
            onClick={() => onSelectIntent(option.id)}
          >
            <span className="intent-icon" aria-hidden="true">{option.icon}</span>
            <span className="intent-label">{option.label}</span>
          </button>
        ))}
      </div>

      {intent === 'music' && (
        <div className="music-format">
          <div className="music-format-grid" role="group" aria-label="Choose a music format">
            {MUSIC_FORMATS.map((format) => (
              <button
                key={format.id}
                type="button"
                className="music-format-card"
                aria-pressed={musicFormat === format.id}
                onClick={() => onSelectMusicFormat(format.id)}
              >
                <span className="music-format-icon" aria-hidden="true">{format.icon}</span>
                <span className="music-format-copy">
                  <strong>{format.label}</strong>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {editing && canContinue && (
        <div className="quiz-actions">
          <button type="button" className="btn primary" onClick={onNext}>
            Continue <span className="arrow" aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </section>
  )
}
