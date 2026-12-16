import type { QuizAnswers } from '../../types'
import type { CatalogItem } from '../../data/catalog-items'
import { formatResetShort, msUntilReset, sessionsRemaining } from '../../sessions'
import { topItem } from '../../shortlist'
import { ClockIcon, ShuffleIcon, SlidersIcon } from '../icons'
import { cn } from '../../utils'
import ContextChips from './ContextChips'
import LoadingCard from './LoadingCard'
import TopPickCard from './TopPickCard'
import AlsoCard from './AlsoCard'

interface ResultsScreenProps {
  answers: QuizAnswers
  picks: CatalogItem[]
  topId: string | null
  finding: boolean
  error: { code: string; message: string } | null
  animate: boolean
  autoplay: boolean
  isSaved: (id: string) => boolean
  onToggleFav: (id: string) => void
  onRotate: () => void
  onMakeTop: (id: string) => void
  onDrawAgain: () => void
  onRetry: () => void
  onAdjustVibe: () => void
}

export default function ResultsScreen({
  answers,
  picks,
  topId,
  finding,
  error,
  animate,
  autoplay,
  isSaved,
  onToggleFav,
  onRotate,
  onMakeTop,
  onDrawAgain,
  onRetry,
  onAdjustVibe,
}: ResultsScreenProps) {
  const top = topItem(picks, topId)
  const others = top ? picks.filter((item) => item.id !== top.id) : picks
  // Rank 1 of the shortlist. Promotion/rotate only changes which pick is
  // featured, so the Top pick badge stays on this item wherever it renders.
  const rankOneId = picks[0]?.id
  const out = sessionsRemaining() === 0
  const resetIn = formatResetShort(msUntilReset())

  return (
    <section className="screen results-screen" aria-label="Your picks">
      <div className="results-top">
        <ContextChips answers={answers} picks={picks} showVerified={picks.length > 0} />
      </div>

      {finding ? (
        <LoadingCard />
      ) : (
        <div id="resultsBody">
          {error && (
            <section className="results-error" role="alert">
              <span className="results-error-mark" aria-hidden="true">!</span>
              <div className="results-error-copy">
                <h2
                  className="results-error-title"
                  data-screen-title={picks.length === 0 ? '' : undefined}
                  tabIndex={picks.length === 0 ? -1 : undefined}
                >
                  {error.code === 'llm_rate_limit'
                    ? 'Recommendation limit reached'
                    : picks.length
                      ? "We couldn't refresh your picks"
                      : "We couldn't fetch your five"}
                </h2>
                <p className="results-error-message">{error.message}</p>
                <div className="results-error-actions">
                  <button type="button" className="btn primary" onClick={onRetry}>
                    Try again
                  </button>
                  {picks.length === 0 && (
                    <button type="button" className="btn ghost" onClick={onAdjustVibe}>
                      Adjust the vibe
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

          {picks.length > 0 && (
            <>
              <div id="topPickWrap">
                {top && (
                  <TopPickCard
                    key={top.id}
                    item={top}
                    saved={isSaved(top.id)}
                    animate={animate}
                    count={picks.length || 5}
                    rankOne={top.id === rankOneId}
                    autoplay={autoplay}
                    onToggleFav={onToggleFav}
                    onRotate={onRotate}
                  />
                )}
              </div>

              <div className="also-head">
                <h2>Also in your shortlist</h2>
                <span>{others.length} more verified</span>
              </div>
              <div className="also-grid">
                {others.map((item) => (
                  <AlsoCard
                    key={item.id}
                    item={item}
                    saved={isSaved(item.id)}
                    isTopPick={item.id === rankOneId}
                    onMakeTop={onMakeTop}
                    onToggleFav={onToggleFav}
                  />
                ))}
              </div>

              <section className={cn('results-actions', out && 'sessions-out')} aria-labelledby="resultsActionsTitle">
                <div className="results-actions-copy">
                  <h2 id="resultsActionsTitle">Keep exploring</h2>
                  <p id="resultsSessionNote">
                    {out
                      ? `You’ve used all 5 sessions today. Rotate is still free — sessions reset in ${resetIn}.`
                      : 'Draw a fresh five (1 session) or fine-tune the vibe. Rotate is free. ' +
                        `${sessionsRemaining()} of 5 sessions left today.`}
                  </p>
                </div>
                <div className="results-actions-buttons">
                  <button
                    type="button"
                    className={cn('btn', 'primary', 'lg', out && 'is-spent')}
                    aria-describedby="resultsSessionNote"
                    title={out
                      ? 'No sessions left today — see when they reset. Rotate is still free.'
                      : 'Replace all five with new picks — uses one of your 5 daily sessions.'}
                    onClick={onDrawAgain}
                  >
                    {out ? (
                      <>
                        <ClockIcon /> <span>Daily limit reached</span>
                      </>
                    ) : (
                      <>
                        <ShuffleIcon /> Draw again
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn ghost lg"
                    aria-label="Adjust the vibe — back to your answers"
                    onClick={onAdjustVibe}
                  >
                    <SlidersIcon /> Adjust the vibe
                  </button>
                </div>
              </section>
              <p className="fair-note results-fair-note">
                {top && top.id !== rankOneId
                  ? 'The model ranks all five. The Top pick badge marks rank 1.'
                  : 'The model ranks all five. Your best match leads.'}
              </p>
            </>
          )}
        </div>
      )}
    </section>
  )
}
