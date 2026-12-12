import type { MusicFormat, QuizAnswers } from '../../types'
import { INTENTS } from '../../data/catalog'

interface IntentStepProps {
  intent: QuizAnswers['intent']
  musicFormat: MusicFormat | null
  onSelectIntent: (id: string) => void
  onSelectMusicFormat: (format: MusicFormat) => void
}

const MUSIC_FORMATS: Array<{ id: MusicFormat; icon: string; label: string; sub: string }> = [
  { id: 'album', icon: '💿', label: 'Albums', sub: 'Full records' },
  { id: 'song', icon: '🎵', label: 'Individual songs', sub: 'One track at a time' },
  { id: 'any', icon: '🎲', label: 'Surprise me', sub: 'Either format' },
]

export default function IntentStep({ intent, musicFormat, onSelectIntent, onSelectMusicFormat }: IntentStepProps) {
  return (
    <section className="quiz-step" aria-labelledby="intentTitle">
      <span className="eyebrow">The format</span>
      <h1 className="quiz-title" id="intentTitle" data-screen-title tabIndex={-1}>
        What are we picking?
      </h1>
      <p className="quiz-sub">Pick one thing — or let us mix movies, TV, books, music and podcasts.</p>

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
            <span className="intent-sub">{option.sub}</span>
          </button>
        ))}
      </div>

      {intent === 'music' && (
        <div className="music-format">
          <div className="music-format-head">
            <span className="music-format-kicker">Music format</span>
            <span className="music-format-note">Five albums, five songs, or let us choose.</span>
          </div>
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
                  <span>{format.sub}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
