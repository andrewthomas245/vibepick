import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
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

type HowIconName = 'film' | 'tv' | 'book' | 'music' | 'mic' | 'sparkle' | 'check' | 'x' | 'star'

const HOW_ICON_PATHS: Record<HowIconName, ReactNode> = {
  film: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M7 3v18M17 3v18M3 9h4M3 15h4M17 9h4M17 15h4" />
    </>
  ),
  tv: (
    <>
      <rect x="2" y="7" width="20" height="15" rx="2" />
      <path d="M17 2l-5 5-5-5" />
    </>
  ),
  book: (
    <>
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </>
  ),
  mic: (
    <>
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <path d="M12 19v3" />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
      <path d="M19 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </>
  ),
  check: <path d="M5 12.5l4.2 4.2L19 7" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  star: <path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.4 9.5l6-.8z" />,
}

function HowIcon({ name }: { name: HowIconName }) {
  return (
    <svg className="how-icon" viewBox="0 0 24 24" aria-hidden="true">
      {HOW_ICON_PATHS[name]}
    </svg>
  )
}

const HOW_TILES: { icon: HowIconName; left: string; top: string; delay: string; picked?: boolean }[] = [
  { icon: 'film', left: '20%', top: '23%', delay: '180ms', picked: true },
  { icon: 'tv', left: '80%', top: '22%', delay: '250ms' },
  { icon: 'book', left: '9%', top: '50%', delay: '320ms' },
  { icon: 'sparkle', left: '91%', top: '50%', delay: '390ms' },
  { icon: 'music', left: '20%', top: '77%', delay: '460ms' },
  { icon: 'mic', left: '80%', top: '77%', delay: '530ms' },
]

const HOW_NOMINEES: { icon: HowIconName; kept: boolean; left: string; top: string; p1: string; p2: string }[] = [
  { icon: 'film', kept: true, left: '35.8%', top: '14.9%', p1: '#d99a55', p2: '#4a2a12' },
  { icon: 'book', kept: false, left: '64.2%', top: '14.9%', p1: '#6b6478', p2: '#272331' },
  { icon: 'music', kept: true, left: '84.2%', top: '35.5%', p1: '#3f9aa8', p2: '#0f2e35' },
  { icon: 'mic', kept: true, left: '84.2%', top: '64.5%', p1: '#c56a84', p2: '#351524' },
  { icon: 'film', kept: false, left: '64.2%', top: '85.1%', p1: '#676178', p2: '#262230' },
  { icon: 'book', kept: true, left: '35.8%', top: '85.1%', p1: '#7c6be0', p2: '#211447' },
  { icon: 'music', kept: false, left: '15.8%', top: '64.5%', p1: '#676178', p2: '#262230' },
  { icon: 'tv', kept: true, left: '15.8%', top: '35.5%', p1: '#4f8fc4', p2: '#122842' },
]

const HOW_PICKS: {
  title: string
  icon: HowIconName
  tx: string
  ty: string
  rotate: string
  z: number
  delayIndex: number
  p1: string
  p2: string
  top?: boolean
  right?: boolean
}[] = [
  { title: 'Diamond Life', icon: 'music', tx: '-136%', ty: '28%', rotate: '-18deg', z: 1, delayIndex: 0, p1: '#8f7cf0', p2: '#241447' },
  { title: 'Dune: Part Two', icon: 'film', tx: '-76%', ty: '10%', rotate: '-9deg', z: 3, delayIndex: 1, p1: '#c48a56', p2: '#3b2513' },
  { title: 'Paddington 2', icon: 'film', tx: '0%', ty: '0%', rotate: '0deg', z: 5, delayIndex: 4, p1: '#e3a55a', p2: '#5a3416', top: true },
  { title: 'The Daily', icon: 'mic', tx: '136%', ty: '28%', rotate: '18deg', z: 1, delayIndex: 2, p1: '#c56a84', p2: '#301520', right: true },
  { title: 'The Midnight Library', icon: 'book', tx: '76%', ty: '10%', rotate: '9deg', z: 3, delayIndex: 3, p1: '#4f9aaa', p2: '#0f2830', right: true },
]

export default function Landing({ onStart }: LandingProps) {
  const cards = useHeroCards()
  const howRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const root = howRef.current
    if (!root) return
    const targets = [...root.querySelectorAll<HTMLElement>('[data-reveal]')]
    if (!('IntersectionObserver' in window)) {
      targets.forEach((el) => el.classList.add('is-visible'))
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) entry.target.classList.add('is-visible')
          else entry.target.classList.remove('is-visible')
        })
      },
      { threshold: 0.22, rootMargin: '0px 0px -6% 0px' },
    )

    targets.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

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

      <section className="how" id="how" aria-labelledby="howTitle" ref={howRef}>
        <header className="how-head how-reveal" data-reveal>
          <span className="eyebrow">How it works</span>
          <h2 id="howTitle">
            Three choices. Five verified picks.
            <br />
            <em>One less decision.</em>
          </h2>
          <p>
            Tell VibePick how you feel and what you're in the mood for. It reads the vibe, nominates a ranked
            shortlist, and lets real catalogues verify every card — so five honest picks make it to you.
          </p>
        </header>

        <div className="how-scenes">
          <article className="how-row">
            <div className="how-copy how-reveal" data-reveal style={{ '--delay': '50ms' } as CSSProperties}>
              <span className="how-step">01</span>
              <span className="how-kicker">Start with a feeling</span>
              <h3>
                Mood first.
                <br />
                Medium second.
              </h3>
              <p>
                Tell VibePick how you feel and what you're in the mood for — a movie, show, book, album, song,
                podcast, or a surprise. Pick from the moods or describe the feeling in your own words; a city is
                optional and only adds weather-aware colour.
              </p>
            </div>

            <div className="how-scene how-vibe how-reveal" data-reveal style={{ '--delay': '130ms' } as CSSProperties}>
              <div className="how-stage how-vibe-stage" aria-hidden="true">
                <div className="how-orb-wrap">
                  <div className="how-orb">
                    <span className="how-orb-emoji">🌧️</span>
                  </div>
                </div>

                {HOW_TILES.map((tile) => (
                  <div
                    key={tile.icon}
                    className="how-tile-wrap"
                    style={{ left: tile.left, top: tile.top, '--d': tile.delay } as CSSProperties}
                  >
                    <div className={`how-tile${tile.picked ? ' is-picked' : ''}`}>
                      <HowIcon name={tile.icon} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="how-custom-card" aria-hidden="true">
                <span className="how-custom-spark">✨</span>
                <span className="how-custom-copy">
                  <small>In your own words</small>
                  <span className="how-custom-line">
                    nostalgic, restless, in love with everything…<span className="how-caret" />
                  </span>
                </span>
              </div>
            </div>
          </article>

          <article className="how-row reverse">
            <div className="how-copy how-reveal" data-reveal style={{ '--delay': '50ms' } as CSSProperties}>
              <span className="how-step">02</span>
              <span className="how-kicker">Real catalogues check every card</span>
              <h3>
                The model nominates.
                <br />
                Catalogues decide.
              </h3>
              <p>
                One LLM call reads the vibe, ranks an oversized shortlist and sketches each card's copy. Every
                nominee is then checked against TMDB, Open Library or iTunes; unverified cards are dropped and
                the next real match moves up in rank order.
              </p>
            </div>

            <div className="how-scene how-verify how-reveal" data-reveal style={{ '--delay': '130ms' } as CSSProperties}>
              <div className="how-stage how-verify-stage" aria-hidden="true">
                <div className="how-seal-wrap">
                  <div className="how-seal">
                    <svg
                      className="how-seal-svg"
                      viewBox="0 0 64 64"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M32 7l19 8v14c0 12-8 21-19 25-11-4-19-13-19-25V15z" />
                      <path d="M23.5 32.5l6 6 11.5-12.5" />
                    </svg>
                  </div>
                </div>

                {HOW_NOMINEES.map((nominee, i) => (
                  <div
                    key={`${nominee.icon}-${i}`}
                    className="how-orbit-item"
                    style={
                      {
                        left: nominee.left,
                        top: nominee.top,
                        '--i': i,
                        '--p1': nominee.p1,
                        '--p2': nominee.p2,
                      } as CSSProperties
                    }
                  >
                    <div className={`how-orbit-card ${nominee.kept ? 'is-kept' : 'is-dropped'}`}>
                      <span className="how-orbit-art">
                        <HowIcon name={nominee.icon} />
                      </span>
                      <span className="how-orbit-mark">
                        <HowIcon name={nominee.kept ? 'check' : 'x'} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </article>

          <article className="how-row">
            <div className="how-copy how-reveal" data-reveal style={{ '--delay': '50ms' } as CSSProperties}>
              <span className="how-step">03</span>
              <span className="how-kicker">Meet your best match</span>
              <h3>
                Five verified picks.
                <br />
                Your best match leads.
              </h3>
              <p>
                The first verified nominee takes the top spot, with four alternatives beside it. Rotate or tap
                another pick to feature it — always free, never a new session. Drawing again costs one of your
                five daily discoveries.
              </p>
            </div>

            <div className="how-scene how-match how-reveal" data-reveal style={{ '--delay': '130ms' } as CSSProperties}>
              <div className="how-stage how-fan-stage" aria-hidden="true">
                {HOW_PICKS.map((pick) => (
                  <div
                    key={pick.title}
                    className={`how-fan-wrap${pick.right ? ' is-right' : ''}`}
                    style={
                      {
                        '--tx': pick.tx,
                        '--ty': pick.ty,
                        '--r': pick.rotate,
                        '--z': pick.z,
                        '--i': pick.delayIndex,
                        '--p1': pick.p1,
                        '--p2': pick.p2,
                      } as CSSProperties
                    }
                  >
                    <div className={`how-fan-card${pick.top ? ' is-top' : ''}`}>
                      <div className="how-fan-art">
                        <HowIcon name={pick.icon} />
                      </div>
                      {pick.top && (
                        <span className="how-top-flag">
                          <HowIcon name="star" />
                          Top pick
                        </span>
                      )}
                      <span className="how-fan-title">{pick.title}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </article>
        </div>

        <div className="how-end how-reveal" data-reveal style={{ '--delay': '60ms' } as CSSProperties}>
          <h3>Five sessions a day, one per new shortlist.</h3>
          <p>
            Failed draws cost none. When today's sessions are gone, History stays open to revisit, rotate and
            favourite your picks until midnight.
          </p>
        </div>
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
