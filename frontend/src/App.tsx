import { useCallback, useEffect, useRef, useState } from 'react'
import type { QuizAnswers, Screen } from './types'
import type { CatalogItem } from './data/catalog-items'
import { BY_ID } from './data/catalog-items'
import { UIContext } from './ui-context'
import type { ToastAction } from './ui-context'
import { canFind, reduceMotion } from './quizLogic'
import { buildShortlist, randomInt } from './shortlist'
import { consumeSession, formatResetShort, msUntilReset, resetSessionsForTesting, sessionSummary, sessionsRemaining } from './sessions'
import { loadSaved, persistSaved } from './favorites'
import type { SavedItem } from './favorites'
import { cn } from './utils'
import TopBar from './components/TopBar'
import Landing from './components/Landing'
import FormScreen from './components/FormScreen'
import ResultsScreen from './components/results/ResultsScreen'
import FavoritesScreen from './components/favorites/FavoritesScreen'
import type { FavFilter } from './components/favorites/FavoritesScreen'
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

  const [picks, setPicks] = useState<CatalogItem[]>([])
  const [topId, setTopId] = useState<string | null>(null)
  const [finding, setFinding] = useState(false)
  const [resultsAnimate, setResultsAnimate] = useState(false)

  const [saved, setSaved] = useState<SavedItem[]>(() => loadSaved())
  // Bumped after every session consume/reset so pill + hints re-read storage.
  const [, setSessionTick] = useState(0)

  // Favorites navigation: where the ✕/Back returns to.
  const [favReturn, setFavReturn] = useState<Screen>('landing')
  const [favFilter, setFavFilter] = useState<FavFilter>('all')

  const [toastState, setToastState] = useState<{ message: string; action?: ToastAction } | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const [liveMessage, setLiveMessage] = useState('')
  const announceTimerRef = useRef<number | null>(null)
  const findTimerRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    if (announceTimerRef.current !== null) window.clearTimeout(announceTimerRef.current)
    if (findTimerRef.current !== null) window.clearTimeout(findTimerRef.current)
  }, [])

  useEffect(() => {
    persistSaved(saved)
  }, [saved])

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

  /** Screen switch with the prototype's side effects (cancel a pending
   *  find, scroll to top, focus the screen title). */
  const goScreen = useCallback((name: Screen) => {
    // No sessions means no questions: any route into the quiz lands on
    // the limit screen (placeholder until the quota chunk).
    const target: Screen = name === 'form' && sessionsRemaining() === 0 ? 'limit' : name
    if (target !== 'results' && findTimerRef.current !== null) {
      window.clearTimeout(findTimerRef.current)
      findTimerRef.current = null
      setFinding(false)
    }
    setScreen(target)
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [])

  // Focus the active screen's title after every switch (the form screen
  // focuses its own step title; that runs later and wins).
  useEffect(() => {
    if (screen === 'form') return
    const active = document.querySelector<HTMLElement>(`.screen:not([hidden])`)
    const title = active?.querySelector<HTMLElement>('[data-screen-title]')
    title?.focus({ preventScroll: true })
  }, [screen, finding])

  const startQuiz = () => {
    // No sessions means no questions: any route into the quiz lands on the
    // limit screen (placeholder until the quota chunk).
    if (sessionsRemaining() === 0) {
      goScreen('limit')
      return
    }
    setQuizStep(0)
    goScreen('form')
  }

  /** Favorites opens over the current screen; Back returns to it. */
  const openFavorites = () => {
    if (screen === 'favorites') return
    setFavReturn(screen)
    setFavFilter('all')
    goScreen('favorites')
  }

  const clearFavorites = () => {
    setSaved([])
    toast('All favorites cleared')
    announce('All favorites cleared.')
  }

  /** Runs for both the first find and "Draw again" from the results. */
  const startFind = () => {
    if (!canFind(answers) || finding) return
    if (sessionsRemaining() === 0) {
      goScreen('limit')
      return
    }
    if (findTimerRef.current !== null) window.clearTimeout(findTimerRef.current)

    const previousPicks = picks
    const currentAnswers = answers

    setResultsAnimate(false)
    setFinding(true)
    goScreen('results')

    findTimerRef.current = window.setTimeout(() => {
      findTimerRef.current = null
      const fresh = buildShortlist(currentAnswers, previousPicks.map((item) => item.id))

      if (!fresh.length) {
        // A failed build consumes nothing; keep the previous five if any.
        setFinding(false)
        toast('Could not build a new set — try another vibe.')
        if (!previousPicks.length) goScreen('form')
        return
      }

      setPicks(fresh)
      // The top pick is rank 1 of the ranked shortlist, not a random draw.
      setTopId(fresh[0].id)
      setFinding(false)
      setResultsAnimate(true)
      // A brand-new shortlist counts against today's allowance. Rotating
      // the top pick from these five does not.
      consumeSessionSafe()
      // recordDiscovery() lands with the history chunk.
      announce(`Five picks ready. Your top pick is ${fresh[0].title}. ${sessionSummary()}`)
      if (sessionsRemaining() === 0) {
        toast(`That was your last session today — resets in ${formatResetShort(msUntilReset())}.`)
      }
    }, reduceMotion() ? 320 : 1150)
  }

  const consumeSessionSafe = () => {
    consumeSession()
    setSessionTick((tick) => tick + 1)
  }

  const rotate = () => {
    if (picks.length < 2) {
      toast('Not enough picks to rotate.')
      return
    }
    const others = picks.filter((item) => item.id !== topId)
    const next = others[randomInt(others.length)]
    setTopId(next.id)
    setResultsAnimate(true)
    toast('Top pick rotated · no session used')
    announce(`Top pick rotated. New pick: ${next.title}. No session used.`)
  }

  const makeTop = (id: string) => {
    const item = picks.find((pick) => pick.id === id)
    if (!item || item.id === topId) return
    setTopId(id)
    setResultsAnimate(true)
    announce(`${item.title} is now your top pick.`)
    document
      .querySelector('.results-screen')
      ?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' })
  }

  const toggleFavorite = (id: string) => {
    const index = saved.findIndex((item) => item.id === id)
    if (index >= 0) {
      const title = saved[index].title
      setSaved((current) => current.filter((item) => item.id !== id))
      toast(`Removed “${title}” from favorites`)
      announce(`${title} removed from favorites.`)
      return
    }
    const item = picks.find((pick) => pick.id === id) ?? BY_ID.get(id)
    if (!item) return
    setSaved((current) => [{ ...(item as CatalogItem), savedAt: Date.now() }, ...current])
    toast(`Saved “${item.title}” to favorites`)
    announce(`${item.title} saved to favorites.`)
  }

  const resetSessions = () => {
    resetSessionsForTesting()
    setSessionTick((tick) => tick + 1)
    toast('Prototype only · daily sessions reset to 5 of 5')
    announce('Prototype sessions reset. Five of five sessions are available.')
  }

  const ui = { toast, announce }
  const isSaved = (id: string) => saved.some((item) => item.id === id)

  return (
    <UIContext.Provider value={ui}>
      <TopBar
        onHome={() => goScreen('landing')}
        onHistory={() => goScreen('history')}
        onFavorites={openFavorites}
        onResetSessions={resetSessions}
        favCount={saved.length}
        historyCount={0}
      />
      <main className="shell">
        {screen === 'landing' && <Landing onStart={startQuiz} />}
        {screen === 'form' && (
          <FormScreen
            answers={answers}
            onAnswers={patchAnswers}
            step={quizStep}
            onStep={setQuizStep}
            onExit={() => goScreen('landing')}
            onFind={startFind}
          />
        )}
        {screen === 'results' && (
          <ResultsScreen
            answers={answers}
            picks={picks}
            topId={topId}
            finding={finding}
            animate={resultsAnimate}
            isSaved={isSaved}
            onToggleFav={toggleFavorite}
            onRotate={rotate}
            onMakeTop={makeTop}
            onDrawAgain={startFind}
            onAdjustVibe={() => goScreen('form')}
          />
        )}
        {screen === 'favorites' && (
          <FavoritesScreen
            saved={saved}
            filter={favFilter}
            onFilter={setFavFilter}
            onBack={() => goScreen(favReturn)}
            onRemove={toggleFavorite}
            onClearAll={clearFavorites}
            onStart={startQuiz}
          />
        )}
        {(screen === 'history' || screen === 'historyDetail' || screen === 'limit') && (
          <PlaceholderScreen screen={screen} onHome={() => goScreen('landing')} />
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
          <h1 className="hero-title" data-screen-title tabIndex={-1}>This screen is coming in a later chunk.</h1>
          <p className="lede">
            Chunk plan: form → results → favorites → history → limit. Favorites, history and the
            limit screen are up next.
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
