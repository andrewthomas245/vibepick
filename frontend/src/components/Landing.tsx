import IosInstallHint from './IosInstallHint'
import { useHeroCards, type HeroCard } from '../heroRotation'

interface LandingProps {
  onStart: () => void
}

function FloatCard({ card, slot }: { card: HeroCard; slot: 1 | 2 | 3 | 4 | 5 }) {
  return (
    <article className={`float-card f${slot}`}>
      <div
        className={`float-poster${card.square ? ' is-square' : ''}`}
        style={{ ['--p1' as string]: card.p1, ['--p2' as string]: card.p2 }}
      >
        <img className="float-art" src={card.src} alt="" />
        <span className="float-tag">{card.tag}</span>
      </div>
    </article>
  )
}

export default function Landing({ onStart }: LandingProps) {
  const cards = useHeroCards()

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
          <FloatCard card={cards[0]} slot={1} />
          <FloatCard card={cards[1]} slot={2} />
          <FloatCard card={cards[2]} slot={3} />
          <FloatCard card={cards[3]} slot={4} />
          <FloatCard card={cards[4]} slot={5} />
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
