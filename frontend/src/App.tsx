import { useState } from 'react'
import type { Screen } from './types'
import TopBar from './components/TopBar'
import Landing from './components/Landing'
import Footer from './components/Footer'

export default function App() {
  const [screen, setScreen] = useState<Screen>('landing')

  return (
    <>
      <TopBar
        onHome={() => setScreen('landing')}
        onHistory={() => setScreen('history')}
        onFavorites={() => setScreen('favorites')}
        favCount={0}
        historyCount={0}
        sessionsText="5/5"
      />
      <main className="shell">
        {screen === 'landing' && <Landing onStart={() => setScreen('form')} />}
        {screen !== 'landing' && <PlaceholderScreen screen={screen} onHome={() => setScreen('landing')} />}
      </main>
      <Footer />
      <div className="toast" role="status" aria-live="polite" />
      <div className="sr-only" aria-live="polite" />
    </>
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
            landing screen and app shell only.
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
