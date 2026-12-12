import IosInstallHint from './IosInstallHint'

interface LandingProps {
  onStart: () => void
}

export default function Landing({ onStart }: LandingProps) {
  return (
    <section className="screen landing-screen" aria-label="Welcome to VibePick">
      <div className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Mood-first picks · verified titles</span>
          <h1 className="hero-title" data-screen-title tabIndex={-1}>
            Stop scrolling.
            <br />
            <span className="grad">Start discovering more.</span>
          </h1>
          <p className="lede">
            Tell VibePick how you feel and what you're in the mood for. Get five recommendations worth
            exploring.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn primary lg" onClick={onStart}>
              Find my pick <span className="arrow" aria-hidden="true">→</span>
            </button>
            <a className="btn ghost lg" href="#how">How it works</a>
          </div>
          <p className="hero-note">No sign-up · 5 sessions a day · Ranked top pick</p>
          <IosInstallHint />
        </div>

        <div className="hero-art" aria-hidden="true">
          <article className="float-card f1">
            <div className="float-poster" style={{ ['--p1' as string]: '#4b6b7a', ['--p2' as string]: '#101d26' }}>
              <img className="float-art" src="/hero/toy-story-5.jpg" alt="" />
              <span className="float-tag">Movie</span>
              <span className="float-name">Toy Story 5</span>
            </div>
          </article>
          <article className="float-card f2">
            <div className="float-poster" style={{ ['--p1' as string]: '#b9472f', ['--p2' as string]: '#241008' }}>
              <img className="float-art" src="/hero/house-of-the-dragon.jpg" alt="" />
              <span className="float-tag">TV show</span>
              <span className="float-name">House of the Dragon</span>
            </div>
          </article>
          <article className="float-card f3">
            <div className="float-poster" style={{ ['--p1' as string]: '#7a6a4f', ['--p2' as string]: '#211c12' }}>
              <img className="float-art" src="/hero/evelyn-hugo.jpg" alt="" />
              <span className="float-tag">Book</span>
              <span className="float-name">The Seven Husbands of Evelyn Hugo</span>
            </div>
          </article>
          <article className="float-card f4">
            <div className="float-poster is-square" style={{ ['--p1' as string]: '#8a5a72', ['--p2' as string]: '#1e1016' }}>
              <img className="float-art" src="/hero/1989.jpg" alt="" />
              <span className="float-tag">Album</span>
              <span className="float-name">1989 · Taylor Swift</span>
            </div>
          </article>
          <article className="float-card f5">
            <div className="float-poster is-square" style={{ ['--p1' as string]: '#5a6a4f', ['--p2' as string]: '#12180e' }}>
              <img className="float-art" src="/hero/jay-shetty.jpg" alt="" />
              <span className="float-tag">Podcast</span>
              <span className="float-name">On Purpose · Jay Shetty</span>
            </div>
          </article>
          <div className="fair-stamp">
            Top Matches<strong>Selected</strong>
          </div>
        </div>
      </div>

      <section className="how" id="how" aria-labelledby="howTitle">
        <span className="eyebrow">How it works</span>
        <h2 id="howTitle">Three choices. Five picks. One less decision.</h2>
        <div className="how-grid">
          <article className="how-card">
            <span className="how-num">01</span>
            <h3>Say the vibe</h3>
            <p>
              Pick a mood, then what you're in the mood for: a movie, TV show, book, album, song or
              podcast — or Surprise me for a mix. A city adds weather-aware picks; location is optional.
            </p>
          </article>
          <article className="how-card">
            <span className="how-num">02</span>
            <h3>Get five real picks</h3>
            <p>
              Every title is checked against its source — TMDB, Open Library, MusicBrainz or Podcast
              Index. No invented picks, and every discovery is kept in your History.
            </p>
          </article>
          <article className="how-card">
            <span className="how-num">03</span>
            <h3>See your best match</h3>
            <p>
              The model ranks all five by fit. Your best match leads, and Rotate is always free — no
              session used.
            </p>
          </article>
        </div>
        <p className="how-note">
          <strong>Five sessions a day, one per new shortlist.</strong> When they're gone, the questions
          wait until midnight — and History stays open to revisit, rotate and favorite your picks.
        </p>
      </section>

      <div className="landing-cta">
        <div>
          <h2>No more scrolling.</h2>
          <p>Five verified picks, ranked for your mood, in under a minute.</p>
        </div>
        <button type="button" className="btn primary" onClick={onStart}>
          Find my pick <span className="arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  )
}
