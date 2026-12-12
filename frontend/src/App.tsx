import { useCallback, useEffect, useRef, useState } from 'react'
import type { QuizAnswers, Screen } from './types'
import { UIContext } from './ui-context'
import type { ToastAction } from './ui-context'
import { cn } from './utils'
import TopBar from './components/TopBar'
import Landing from './components/Landing'
import FormScreen from './components/FormScreen'
import Footer from './components/Footer'

const INITIAL_ANSWERS: QuizAnswers = {
  city: null,
  mood: null,
  customMood: '',
  intent: null,
  musicFormat: null,
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('landing')
  const [quizStep, setQuizStep] = useState(0)
  const [answers, setAnswers] = useState<QuizAnswers>(INITIAL_ANSWERS)

  const [toastState, setToastState] = useState<{ message: string; action?: ToastAction } | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const [liveMessage, setLiveMessage] = useState('')
  const announceTimerRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    if (announceTimerRef.current !== null) window.clearTimeout(announceTimerRef.current)
  }, [])

  const toast = useCallback((message: string, action?: ToastAction) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    setToastState({ message, action })
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null
      setToastState(null)
    }, action ? 5200 : 2600)
  }, [])

  const announce = useCallback((message: string) => {
    setLiveMessage('')
    if (announceTimerRef.current !== null) window.clearTimeout(announceTimerRef.current)
    announceTimerRef.current = window.setTimeout(() => {
      announceTimerRef.current = null
      setLiveMessage(message)
    }, 30)
  }, [])

  const patchAnswers = useCallback((patch: Partial<QuizAnswers>) => {
    setAnswers((current) => ({ ...current, ...patch }))
  }, [])

  const runToastAction = () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    const action = toastState?.action ?? null
    setToastState(null)
    action?.onClick()
  }

  const startQuiz = () => {
    setQuizStep(0)
    setScreen('form')
  }

  const ui = { toast, announce }

  return (
    <UIContext.Provider value={ui}>
      <TopBar
        onHome={() => setScreen('landing')}
        onHistory={() => setScreen('history')}
        onFavorites={() => setScreen('favorites')}
        favCount={0}
        historyCount={0}
        sessionsText="5/5"
      />
      <main className="shell">
        {screen === 'landing' && <Landing onStart={startQuiz} />}
        {screen === 'form' && (
          <FormScreen
            answers={answers}
            onAnswers={patchAnswers}
            step={quizStep}
            onStep={setQuizStep}
            onExit={() => setScreen('landing')}
            onFind={() => setScreen('results')}
          />
        )}
        {(screen === 'results' || screen === 'favorites' || screen === 'history' || screen === 'historyDetail' || screen === 'limit') && (
          <PlaceholderScreen screen={screen} onHome={() => setScreen('landing')} />
        )}
      </main>
      <Footer />
      <div className={cn('toast', toastState && 'show', toastState?.action && 'has-action')} role="status" aria-live="polite">
        {toastState && (
          <>
            <span>{toastState.message}</span>
            {toastState.action && (
              <button type="button" className="toast-action" onClick={runToastAction}>
                {toastState.action.label || 'Undo'}
              </button>
            )}
          </>
        )}
      </div>
      <div className="sr-only" aria-live="polite">{liveMessage}</div>
    </UIContext.Provider>
  )
}

/* Temporary stand-in for screens that arrive in later implementation chunks. */
function PlaceholderScreen({ screen, onHome }: { screen: Screen; onHome: () => void }) {
  return (
    <section className="screen landing-screen" aria-label="Not built yet">
      <div className="hero">
        <div className="hero-copy">
          <span className="eyebrow">In progress</span>
          <h1 className="hero-title">This screen is coming in a later chunk.</h1>
          <p className="lede">
            Chunk plan: form → results → favorites → history → limit. The current chunk implements the
            quiz form only.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn primary lg" onClick={onHome}>
              <span className="arrow" aria-hidden="true">←</span> Back to home
            </button>
          </div>
          <p className="hero-note">Selected screen: {screen}</p>
        </div>
      </div>
    </section>
  )
}
