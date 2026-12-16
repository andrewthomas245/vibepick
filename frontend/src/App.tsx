import { useCallback, useEffect, useRef, useState } from 'react'
import type { QuizAnswers, Screen } from './types'
import type { CatalogItem } from './data/catalog-items'
import { BY_ID } from './data/catalog-items'
import { UIContext } from './ui-context'
import type { ToastAction } from './ui-context'
import { canFind, reduceMotion } from './quizLogic'
import { randomInt } from './shortlist'
import { discoverFromEngine } from './discover'
import { consumeSession, formatResetShort, msUntilReset, resetSessionsForTesting, sessionSummary, sessionsRemaining } from './sessions'
import { loadHistory, makeDiscoveryRecord, persistHistory, snapshotCity } from './history'
import type { HistoryRecord } from './history'
import { getSnapshot, stopPreview } from './previewPlayer'
import { setAutoplayEnabled, useAutoplay } from './autoplay'
import { loadSaved, persistSaved } from './favorites'
import type { SavedItem } from './favorites'
import { cn } from './utils'
import TopBar from './components/TopBar'
import Landing from './components/Landing'
import FormScreen from './components/FormScreen'
import ResultsScreen from './components/results/ResultsScreen'
import FavoritesScreen from './components/favorites/FavoritesScreen'
import type { FavFilter } from './components/favorites/FavoritesScreen'
import FavoriteDetailScreen from './components/favorites/FavoriteDetailScreen'
import HistoryScreen from './components/history/HistoryScreen'
import HistoryDetailScreen from './components/history/HistoryDetailScreen'
import LimitScreen from './components/limit/LimitScreen'
import Footer from './components/Footer'

/** Keep a preview that belongs to the item becoming featured; stop anything else. */
function stopPreviewUnless(id: string) {
  if (getSnapshot().activeId === id) return
  stopPreview()
}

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
  // True once the user is revising an existing vibe (Adjust the vibe or a
  // Review edit button). Edits wait for Continue instead of auto-advancing.
  const [editingVibe, setEditingVibe] = useState(false)
  const autoplay = useAutoplay()

  const [picks, setPicks] = useState<CatalogItem[]>([])
  const [topId, setTopId] = useState<string | null>(null)
  const [finding, setFinding] = useState(false)
  const [findError, setFindError] = useState<{ code: string; message: string } | null>(null)
  const [resultsAnimate, setResultsAnimate] = useState(false)
  // The history record behind the current results, so favorites saved here
  // can link back to the other four picks.
  const [resultsRecordId, setResultsRecordId] = useState<string | null>(null)

  const [saved, setSaved] = useState<SavedItem[]>(() => loadSaved())
  // Bumped after every session consume/reset so pill + hints re-read storage.
  const [, setSessionTick] = useState(0)

  // History: one record per successful find, plus detail navigation state.
  const [history, setHistory] = useState<HistoryRecord[]>(() => loadHistory())
  const [historyReturn, setHistoryReturn] = useState<Screen>('landing')
  const [historyOpenId, setHistoryOpenId] = useState<string | null>(null)
  const [historyTopId, setHistoryTopId] = useState<string | null>(null)
  // Where the history-detail Back button returns; favorites can open a record.
  const [historyDetailReturn, setHistoryDetailReturn] = useState<Screen>('history')

  // Favorites navigation: where the ✕/Back returns to.
  const [favReturn, setFavReturn] = useState<Screen>('landing')
  const [favFilter, setFavFilter] = useState<FavFilter>('all')
  const [favoriteOpenId, setFavoriteOpenId] = useState<string | null>(null)

  const [toastState, setToastState] = useState<{ message: string; action?: ToastAction } | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const [liveMessage, setLiveMessage] = useState('')
  const announceTimerRef = useRef<number | null>(null)
  const findTimerRef = useRef<number | null>(null)
  // Bumped whenever a find starts or the user leaves the results screen,
  // so a late response can never spend quota for a screen they left.
  const findTokenRef = useRef(0)

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    if (announceTimerRef.current !== null) window.clearTimeout(announceTimerRef.current)
    if (findTimerRef.current !== null) window.clearTimeout(findTimerRef.current)
  }, [])

  useEffect(() => {
    persistSaved(saved)
  }, [saved])

  useEffect(() => {
    persistHistory(history)
  }, [history])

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
    // the limit screen.
    const target: Screen = name === 'form' && sessionsRemaining() === 0 ? 'limit' : name
    if (target !== 'results') {
      findTokenRef.current += 1
      setFindError(null)
      if (findTimerRef.current !== null) {
        window.clearTimeout(findTimerRef.current)
        findTimerRef.current = null
      }
      setFinding(false)
    }
    setScreen(target)
    if (target === 'limit') {
      const out = sessionsRemaining() === 0
      announce(
        out
          ? `You’ve explored enough for today. Sessions reset in ${formatResetShort(msUntilReset())}.`
          : 'Your daily sessions have reset. Five free picks are ready.',
      )
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [announce])

  // Focus the active screen's title after every switch (the form screen
  // focuses its own step title; that runs later and wins).
  useEffect(() => {
    if (screen === 'form') return
    const active = document.querySelector<HTMLElement>(`.screen:not([hidden])`)
    const title = active?.querySelector<HTMLElement>('[data-screen-title]')
    title?.focus({ preventScroll: true })
  }, [screen, finding])

  // A preview belongs to the card that started it. Navigation normally stops
  // playback so audio never follows the user somewhere it no longer makes
  // sense - but a favourite's "View the other four" hand-off features the
  // very same item on the next screen, so the clip carries on.
  const featuredOnScreen =
    screen === 'historyDetail'
      ? historyTopId || history.find((item) => item.id === historyOpenId)?.topId || null
      : screen === 'favoriteDetail'
        ? favoriteOpenId
        : null
  // Mirrored into a ref so the effect below reacts to screen changes only,
  // while still seeing the destination screen's featured item.
  const featuredRef = useRef<string | null>(null)
  useEffect(() => {
    featuredRef.current = featuredOnScreen
  })

  useEffect(() => {
    const active = getSnapshot().activeId
    if (active && active === featuredRef.current) return
    stopPreview()
  }, [screen])

  useEffect(() => {
    const active = getSnapshot().activeId
    if (active && !picks.some((pick) => pick.id === active)) stopPreview()
  }, [picks])

  const startQuiz = () => {
    // No sessions means no questions: any route into the quiz lands on the
    // limit screen (placeholder until the quota chunk).
    if (sessionsRemaining() === 0) {
      goScreen('limit')
      return
    }
    setEditingVibe(false)
    setQuizStep(0)
    goScreen('form')
  }

  /** Favorites opens over the current screen; Back returns to it. */
  const openFavorites = () => {
    if (screen === 'favorites') return
    if (screen === 'favoriteDetail') {
      goScreen('favorites')
      return
    }
    setFavReturn(screen)
    setFavFilter('all')
    goScreen('favorites')
  }

  const openFavoriteEntry = (id: string) => {
    if (!saved.some((item) => item.id === id)) return
    setFavoriteOpenId(id)
    goScreen('favoriteDetail')
  }

  const clearFavorites = () => {
    setSaved([])
    toast('All favorites cleared')
    announce('All favorites cleared.')
  }

  /** History opens over the current screen; Back returns to it. */
  const openHistory = () => {
    if (screen === 'history') return
    if (screen !== 'historyDetail') setHistoryReturn(screen)
    goScreen('history')
  }

  const openHistoryEntry = (id: string, pickId?: string, returnTo: Screen = 'history') => {
    const record = history.find((item) => item.id === id)
    if (!record) {
      toast('That discovery is no longer in your history.')
      return
    }
    const chosen = pickId && record.picks.some((pick) => pick.id === pickId) ? pickId : null
    setHistoryOpenId(id)
    setHistoryTopId(chosen || record.topId || record.picks[0].id)
    setHistoryDetailReturn(returnTo)
    goScreen('historyDetail')
  }

  const deleteHistoryEntry = (id: string) => {
    const index = history.findIndex((item) => item.id === id)
    const record = history[index]
    if (!record) return

    setHistory((current) => current.filter((item) => item.id !== id))
    if (historyOpenId === id) {
      setHistoryOpenId(null)
      goScreen('history')
    }
    toast('Discovery removed', {
      label: 'Undo',
      onClick: () => {
        setHistory((current) => {
          const restored = current.slice()
          restored.splice(Math.min(index, restored.length), 0, record)
          return restored
        })
        toast('Discovery restored')
        announce('Discovery restored to history.')
      },
    })
    announce('Discovery deleted from history. Favorites are unchanged.')
  }

  const clearHistory = () => {
    setHistory([])
    toast('Discovery history cleared')
    announce('Discovery history cleared. Favorites are unchanged.')
  }

  /** Fired by the limit screen's ticker when the local day flips. */
  const handleDayReset = useCallback(() => {
    setSessionTick((tick) => tick + 1)
    announce('Your daily sessions have reset. Five free picks are ready.')
  }, [announce])

  const rotateHistoryPick = () => {
    const record = history.find((item) => item.id === historyOpenId)
    if (!record || record.picks.length < 2) return
    const others = record.picks.filter((pick) => pick.id !== historyTopId)
    const next = others[randomInt(others.length)]
    stopPreviewUnless(next.id)
    setHistoryTopId(next.id)
    toast('Rotated · no session used')
    announce(`Rotated. Now showing ${next.title}. No session used.`)
  }

  const makeHistoryTop = (id: string) => {
    const record = history.find((item) => item.id === historyOpenId)
    if (!record) return
    const item = record.picks.find((pick) => pick.id === id)
    if (!item || item.id === historyTopId) return
    stopPreviewUnless(id)
    setHistoryTopId(id)
    announce(`${item.title} is now featured at the top.`)
    document
      .querySelector('.history-detail-screen')
      ?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' })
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
    const token = findTokenRef.current + 1
    findTokenRef.current = token

    stopPreview()
    setResultsAnimate(false)
    setFindError(null)
    setFinding(true)
    goScreen('results')

    // Kick the build off immediately; the reveal beat still plays while
    // the search runs, so the engine adds no extra waiting. Every engine
    // failure is explicit — we never silently substitute unverified
    // local picks or charge a session for a failed generation.
    const build = discoverFromEngine(currentAnswers, previousPicks.map((item) => item.id))

    // Warm the image cache while the reveal beat still plays, so the
    // covers are ready (or close) when the results paint.
    build.then((result) => {
      if (!result.ok) return
      for (const item of result.picks) {
        if (item.image) { const warm = new Image(); warm.src = item.image }
      }
    }).catch(() => { /* the main handler reports real failures */ })

    findTimerRef.current = window.setTimeout(() => {
      findTimerRef.current = null
      build.then((result) => {
        if (findTokenRef.current !== token) return
        if (!result.ok) {
          // Failed discovery consumes nothing; keep the previous five if any
          // and show the failure message on the results screen.
          setFinding(false)
          setFindError({ code: result.code, message: result.message })
          announce(result.message)
          return
        }

        const fresh = result.picks
        setFindError(null)
        setPicks(fresh)
        // The top pick is rank 1 of the ranked shortlist, not a random draw.
        setTopId(fresh[0].id)
        setFinding(false)
        setResultsAnimate(true)
        // Only a successful, verified five spends today's allowance.
        // Rotating the top pick from these five does not.
        consumeSessionSafe()
        // Snapshot the discovery into history with the answers that made it.
        const record = makeDiscoveryRecord(fresh, {
          mood: currentAnswers.mood ?? '',
          customMood: currentAnswers.mood === 'custom' ? currentAnswers.customMood.trim() : '',
          intent: currentAnswers.intent ?? '',
          musicFormat: currentAnswers.intent === 'music' ? (currentAnswers.musicFormat ?? '') : '',
          city: snapshotCity(currentAnswers.city),
        }, fresh[0].id)
        setHistory((current) => [record, ...current])
        setResultsRecordId(record.id)
        announce(`Five picks ready. Your top pick is ${fresh[0].title}. ${sessionSummary()}`)
        if (sessionsRemaining() === 0) {
          toast(`That was your last session today — resets in ${formatResetShort(msUntilReset())}.`)
        }
      }).catch(() => {
        if (findTokenRef.current !== token) return
        const message = 'Something went wrong. Please try again later.'
        setFinding(false)
        setFindError({ code: 'server_error', message })
        announce(message)
      })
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
    stopPreviewUnless(next.id)
    setTopId(next.id)
    setResultsAnimate(true)
    toast('Rotated · no session used')
    announce(`Rotated. Now showing ${next.title}. No session used.`)
  }

  const makeTop = (id: string) => {
    const item = picks.find((pick) => pick.id === id)
    if (!item || item.id === topId) return
    stopPreviewUnless(id)
    setTopId(id)
    setResultsAnimate(true)
    announce(`${item.title} is now featured at the top.`)
    document
      .querySelector('.results-screen')
      ?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' })
  }

  const toggleFavorite = (id: string, historyId?: string | null) => {
    const index = saved.findIndex((item) => item.id === id)
    if (index >= 0) {
      const title = saved[index].title
      setSaved((current) => current.filter((item) => item.id !== id))
      toast(`Removed “${title}” from favorites`)
      announce(`${title} removed from favorites.`)
      return
    }
    // Picks opened from History live only in the saved record (engine
    // results are generated at runtime, not part of the static catalog),
    // so fall back to searching the history snapshots too.
    const sourceRecord =
      history.find((record) => record.id === historyId) ??
      history.find((record) => record.picks.some((pick) => pick.id === id))
    const historyItem = sourceRecord?.picks.find((pick) => pick.id === id)
    const item = picks.find((pick) => pick.id === id) ?? BY_ID.get(id) ?? historyItem
    if (!item) return
    // Remember whether this was rank 1 (the Top pick badge) and which
    // discovery it came from, so Favorites can link back to the other four.
    const topPick = sourceRecord ? sourceRecord.picks[0]?.id === id : false
    setSaved((current) => [{
      ...(item as CatalogItem),
      savedAt: Date.now(),
      topPick,
      ...(sourceRecord ? { historyId: sourceRecord.id } : {}),
    }, ...current])
    toast(`Saved “${item.title}” to favorites`)
    announce(`${item.title} saved to favorites.`)
  }

  const resetSessions = () => {
    resetSessionsForTesting()
    setSessionTick((tick) => tick + 1)
    toast('Dev only · daily sessions reset to 5 of 5')
    announce('Sessions reset for development. Five of five sessions are available.')
  }

  const toggleAutoplay = () => {
    const next = !autoplay
    setAutoplayEnabled(next)
    toast(next ? 'Autoplay on · music previews play themselves' : 'Autoplay off')
    announce(next ? 'Autoplay on. Music previews will play automatically.' : 'Autoplay off.')
  }

  const ui = { toast, announce }
  const isSaved = (id: string) => saved.some((item) => item.id === id)
  const openRecord = history.find((item) => item.id === historyOpenId) || null
  const openFavorite = saved.find((item) => item.id === favoriteOpenId) || null

  return (
    <UIContext.Provider value={ui}>
      <TopBar
        onHome={() => goScreen('landing')}
        onHistory={openHistory}
        onFavorites={openFavorites}
        onResetSessions={resetSessions}
        autoplay={autoplay}
        onToggleAutoplay={toggleAutoplay}
        favCount={saved.length}
        historyCount={history.length}
      />
      <main className="shell">
        {screen === 'landing' && <Landing onStart={startQuiz} />}
        {screen === 'form' && (
          <FormScreen
            answers={answers}
            onAnswers={patchAnswers}
            step={quizStep}
            onStep={setQuizStep}
            editing={editingVibe}
            onStartEditing={() => setEditingVibe(true)}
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
            error={findError}
            animate={resultsAnimate}
            autoplay={autoplay}
            isSaved={isSaved}
            onToggleFav={(id) => toggleFavorite(id, resultsRecordId)}
            onRotate={rotate}
            onMakeTop={makeTop}
            onDrawAgain={startFind}
            onRetry={startFind}
            onAdjustVibe={() => {
              setEditingVibe(true)
              goScreen('form')
            }}
          />
        )}
        {(screen === 'favorites' || (screen === 'favoriteDetail' && !openFavorite)) && (
          <FavoritesScreen
            saved={saved}
            filter={favFilter}
            onFilter={setFavFilter}
            onBack={() => goScreen(favReturn)}
            onOpen={openFavoriteEntry}
            onRemove={toggleFavorite}
            onClearAll={clearFavorites}
            onStart={startQuiz}
          />
        )}
        {screen === 'favoriteDetail' && openFavorite && (
          <FavoriteDetailScreen
            item={openFavorite}
            sourceRecordId={
              openFavorite.historyId && history.some((record) => record.id === openFavorite.historyId)
                ? openFavorite.historyId
                : undefined
            }
            onOpenSource={(recordId) => openHistoryEntry(recordId, openFavorite.id, 'favoriteDetail')}
            onBack={() => goScreen('favorites')}
            autoplay={autoplay}
            onRemove={(id) => {
              toggleFavorite(id)
              goScreen('favorites')
            }}
          />
        )}
        {(screen === 'history' || (screen === 'historyDetail' && !openRecord)) && (
          <HistoryScreen
            history={history}
            onBack={() => goScreen(historyReturn)}
            onOpen={openHistoryEntry}
            onDelete={deleteHistoryEntry}
            onClearAll={clearHistory}
            onStart={startQuiz}
          />
        )}
        {screen === 'historyDetail' && openRecord && (
          <HistoryDetailScreen
            record={openRecord}
            topId={historyTopId || openRecord.topId}
            isSaved={isSaved}
            onToggleFav={(id) => toggleFavorite(id, openRecord.id)}
            onRotate={rotateHistoryPick}
            onMakeTop={makeHistoryTop}
            autoplay={autoplay}
            onBack={() => goScreen(historyDetailReturn)}
            backLabel={historyDetailReturn === 'favoriteDetail' ? 'Back to Favorites' : undefined}
          />
        )}
        {screen === 'limit' && (
          <LimitScreen
            out={sessionsRemaining() === 0}
            hasPicks={picks.length > 0}
            onHistory={openHistory}
            onHome={() => goScreen('landing')}
            onPicks={() => goScreen('results')}
            onDayReset={handleDayReset}
          />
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
