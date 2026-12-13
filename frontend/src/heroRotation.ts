import { useEffect, useState } from 'react'

/* =====================================================================
   VibePick — daily hero rotation

   The landing page shows five real posters: one movie, one TV show,
   one book, one album and one podcast. Each category has its own pool
   and advances one title per day. Pool sizes are deliberately mismatched
   (30/19/20/18/14), so the *set* on screen does not repeat for ~65 years
   even though each category recycles every 14-30 days.

   "Every day at 8 AM" is a date calculation, not a scheduled job:
   the visible day flips at 08:00 local time. That keeps the landing
   page fully static (no API call, no cron, no cold start) and gives
   every visitor the next set at their own morning.

   Poster files live in frontend/public/hero/ and /hero/rotation/.
   Rebuild the pool with: node scripts/fetch-hero-posters.mjs
   ===================================================================== */

const ROTATION_HOUR = 8
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** Day 0 is 13 December 2026 so the launch day keeps the original five. */
const EPOCH_DAY = localDayNumber(new Date(2026, 11, 13))

export type HeroSlot = 'movie' | 'tv' | 'book' | 'album' | 'podcast'

export interface HeroCard {
  slot: HeroSlot
  tag: string
  src: string
  p1: string
  p2: string
  square: boolean
}

const MOVIES = [
  '/hero/rotation/movie-toy-story-5.jpg',
  '/hero/rotation/movie-the-notebook.jpg',
  '/hero/rotation/movie-dune-part-two.jpg',
  '/hero/rotation/movie-eeaao.jpg',
  '/hero/rotation/movie-spirited-away.jpg',
  '/hero/rotation/movie-la-la-land.jpg',
  '/hero/rotation/movie-knives-out.jpg',
  '/hero/rotation/movie-grand-budapest.jpg',
  '/hero/rotation/movie-paddington-2.jpg',
  '/hero/rotation/movie-arrival.jpg',
  '/hero/rotation/movie-top-gun-maverick.jpg',
  '/hero/rotation/movie-before-sunrise.jpg',
  '/hero/rotation/movie-fury-road.jpg',
  '/hero/rotation/movie-spider-verse.jpg',
  '/hero/rotation/movie-star-wars.jpg',
  '/hero/rotation/movie-lion-king.jpg',
  '/hero/rotation/movie-beauty-and-the-beast.jpg',
  '/hero/rotation/movie-aladdin.jpg',
  '/hero/rotation/movie-frozen.jpg',
  '/hero/rotation/movie-roma.jpg',
  '/hero/rotation/movie-the-irishman.jpg',
  '/hero/rotation/movie-coda.jpg',
  '/hero/rotation/movie-glass-onion.jpg',
  '/hero/rotation/movie-the-odyssey.jpg',
  '/hero/rotation/movie-spider-man-brand-new-day.jpg',
  '/hero/rotation/movie-hunger-games-sunrise.jpg',
  '/hero/rotation/movie-super-mario-galaxy.jpg',
  '/hero/rotation/movie-mandalorian-and-grogu.jpg',
  '/hero/rotation/movie-moana-2026.jpg',
  '/hero/rotation/movie-project-hail-mary.jpg',
]

const TV = [
  '/hero/rotation/tv-house-of-the-dragon.jpg',
  '/hero/rotation/tv-severance.jpg',
  '/hero/rotation/tv-the-bear.jpg',
  '/hero/rotation/tv-shogun.jpg',
  '/hero/rotation/tv-stranger-things.jpg',
  '/hero/rotation/tv-the-last-of-us.jpg',
  '/hero/rotation/tv-succession.jpg',
  '/hero/rotation/tv-ted-lasso.jpg',
  '/hero/rotation/tv-fleabag.jpg',
  '/hero/rotation/tv-the-white-lotus.jpg',
  '/hero/rotation/tv-breaking-bad.jpg',
  '/hero/rotation/tv-chernobyl.jpg',
  '/hero/rotation/tv-arcane.jpg',
  '/hero/rotation/tv-friends.jpg',
  '/hero/rotation/tv-the-studio.jpg',
  '/hero/rotation/tv-adolescence.jpg',
  '/hero/rotation/tv-cape-fear.jpg',
  '/hero/rotation/tv-blade-runner-2099.jpg',
  '/hero/rotation/tv-scrubs-2026.jpg',
]

const BOOKS = [
  '/hero/rotation/book-evelyn-hugo.jpg',
  '/hero/rotation/book-project-hail-mary.jpg',
  '/hero/rotation/book-tomorrow-and-tomorrow.jpg',
  '/hero/rotation/book-the-midnight-library.jpg',
  '/hero/rotation/book-normal-people.jpg',
  '/hero/rotation/book-klara-and-the-sun.jpg',
  '/hero/rotation/book-piranesi.jpg',
  '/hero/rotation/book-circe.jpg',
  '/hero/rotation/book-song-of-achilles.jpg',
  '/hero/rotation/book-educated.jpg',
  '/hero/rotation/book-the-secret-history.jpg',
  '/hero/rotation/book-lessons-in-chemistry.jpg',
  '/hero/rotation/book-1984.jpg',
  '/hero/rotation/book-pride-and-prejudice.jpg',
  '/hero/rotation/book-the-hobbit.jpg',
  '/hero/rotation/book-harry-potter-stone.jpg',
  '/hero/rotation/book-fourth-wing.jpg',
  '/hero/rotation/book-the-housemaid.jpg',
  '/hero/rotation/book-acotar.jpg',
  '/hero/rotation/book-let-them-theory.jpg',
]

const ALBUMS = [
  '/hero/rotation/album-1989-taylors-version.jpg',
  '/hero/rotation/album-random-access-memories.jpg',
  '/hero/rotation/album-rumours.jpg',
  '/hero/rotation/album-sos.jpg',
  '/hero/rotation/album-good-kid-maad-city.jpg',
  '/hero/rotation/album-thriller.jpg',
  '/hero/rotation/album-after-hours.jpg',
  '/hero/rotation/album-melodrama.jpg',
  '/hero/rotation/album-back-to-black.jpg',
  '/hero/rotation/album-abbey-road.jpg',
  '/hero/rotation/album-miseducation.jpg',
  '/hero/rotation/album-the-art-of-loving.jpg',
  '/hero/rotation/album-hit-me-hard-and-soft.jpg',
  '/hero/rotation/album-short-n-sweet.jpg',
  '/hero/rotation/album-midwest-princess.jpg',
  '/hero/rotation/album-guts.jpg',
  '/hero/rotation/album-olivia-rodrigo-2026.jpg',
  '/hero/rotation/album-wuthering-heights.jpg',
]

const PODCASTS = [
  '/hero/rotation/podcast-jay-shetty.jpg',
  '/hero/rotation/podcast-the-daily.jpg',
  '/hero/rotation/podcast-huberman-lab.jpg',
  '/hero/rotation/podcast-serial.jpg',
  '/hero/rotation/podcast-radiolab.jpg',
  '/hero/rotation/podcast-stuff-you-should-know.jpg',
  '/hero/rotation/podcast-99-percent-invisible.jpg',
  '/hero/rotation/podcast-freakonomics-radio.jpg',
  '/hero/rotation/podcast-hidden-brain.jpg',
  '/hero/rotation/podcast-smartless.jpg',
  '/hero/rotation/podcast-diary-of-a-ceo.jpg',
  '/hero/rotation/podcast-call-her-daddy.jpg',
  '/hero/rotation/podcast-crime-junkie.jpg',
  '/hero/rotation/podcast-conan-needs-a-friend.jpg',
]

const STYLE: Record<HeroSlot, Omit<HeroCard, 'slot' | 'src'>> = {
  movie: { tag: 'Movie', p1: '#4b6b7a', p2: '#101d26', square: false },
  tv: { tag: 'TV show', p1: '#b9472f', p2: '#241008', square: false },
  book: { tag: 'Book', p1: '#7a6a4f', p2: '#211c12', square: false },
  album: { tag: 'Album', p1: '#8a5a72', p2: '#1e1016', square: true },
  podcast: { tag: 'Podcast', p1: '#5a6a4f', p2: '#12180e', square: true },
}

const POOLS: Record<HeroSlot, readonly string[]> = {
  movie: MOVIES,
  tv: TV,
  book: BOOKS,
  album: ALBUMS,
  podcast: PODCASTS,
}

/** Local calendar day number, used only for the difference. */
function localDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS)
}

/**
 * Whole days since launch, with the boundary at 08:00 local time.
 * Before 08:00 the previous day's set is still current.
 */
export function heroRotationDay(now: Date = new Date()): number {
  const shifted = new Date(now.getTime() - ROTATION_HOUR * HOUR_MS)
  return localDayNumber(shifted) - EPOCH_DAY
}

/** The next 08:00 local boundary (strictly in the future). */
export function nextHeroRotation(now: Date = new Date()): Date {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), ROTATION_HOUR, 0, 0, 0)
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1)
  return next
}

function pick(pool: readonly string[], day: number): string {
  const index = ((day % pool.length) + pool.length) % pool.length
  return pool[index]
}

function card(slot: HeroSlot, day: number): HeroCard {
  return { slot, src: pick(POOLS[slot], day), ...STYLE[slot] }
}

/** The five cards that belong on screen at `now` (defaults to right now). */
export function heroCardsFor(now: Date = new Date()): HeroCard[] {
  const day = heroRotationDay(now)
  return [card('movie', day), card('tv', day), card('book', day), card('album', day), card('podcast', day)]
}

/**
 * Live cards for the landing page. A tab left open across 08:00 swaps
 * the set in place instead of waiting for a reload.
 */
export function useHeroCards(): HeroCard[] {
  const [cards, setCards] = useState<HeroCard[]>(() => heroCardsFor())

  useEffect(() => {
    let timer = 0
    const schedule = () => {
      const now = new Date()
      const next = nextHeroRotation(now)
      timer = window.setTimeout(() => {
        setCards(heroCardsFor())
        schedule()
      }, Math.max(1000, next.getTime() - now.getTime() + 500))
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [])

  return cards
}
