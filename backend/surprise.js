/* =====================================================================
   VibePick discovery engine — surprise mixing (phase 2, final chunk)

   "Surprise me" draws one pick-set from EVERY live source at once and
   mixes them like the curated engine does: one music format up front
   (an album and a song never share a shortlist), a random plan of 2-5
   mediums, one pick seeded per planned source, the remaining slots
   filled unevenly from the same sources.

   All five sources run in parallel with the same mood options — for
   custom moods the interpreter dedupes in-flight, so one phrase means
   one interpretation shared by every source. A source that comes back
   short (its own funnel failed) simply drops out of the plan; fewer
   than two healthy sources fails the draw and the client serves the
   curated catalog, exactly like any failed generation.

   Ranking across sources is the one place scores from different
   scorers meet. It works because every source's score is mood-fit
   dominated by the same weights (primary match ×3, keyword ×1.5,
   popularity ≤0.8, jitter ×0.5) — so the strongest mood fit of the
   evening is rank 1, never random, regardless of which shelf it
   came from.
   ===================================================================== */

import { discoverMoviesTv } from './engine.js'
import { discoverBooks } from './books.js'
import { discoverPodcasts } from './podcasts.js'
import { discoverMusic } from './music.js'

export async function discoverSurprise(options) {
  // One music format per draw — albums and songs never mix (spec).
  const musicFormat = Math.random() < 0.5 ? 'album' : 'song'

  const runs = [
    discoverMoviesTv('movie', options),
    discoverMoviesTv('tv', options),
    discoverBooks(options),
    discoverPodcasts(options),
    discoverMusic(musicFormat, options),
  ]
  const sources = ['movie', 'tv', 'book', 'podcast', musicFormat]

  const results = await Promise.allSettled(runs)
  const healthy = []
  results.forEach((result, index) => {
    if (result.status === 'fulfilled' &&
        Array.isArray(result.value.picks) && result.value.picks.length === 5) {
      healthy.push(result.value)
    }
  })

  // A single surviving source is not a mix — fail honestly.
  if (healthy.length < 2) return { picks: [], moodKey: 'custom', interpretation: null }

  // The plan: a random 2-5 of the healthy sources, one seeded pick
  // each, then uneven fills from the same sources.
  const shuffled = [...healthy].sort(() => Math.random() - 0.5)
  const count = Math.min(2 + Math.floor(Math.random() * 4), shuffled.length)
  const queues = shuffled.slice(0, count).map((result) => [...result.picks])

  const picks = []
  for (const queue of queues) {
    if (queue.length) picks.push(queue.shift())
  }
  let guard = 0
  while (picks.length < 5 && guard < 40) {
    guard += 1
    const available = queues.filter((queue) => queue.length)
    if (!available.length) break
    picks.push(available[Math.floor(Math.random() * available.length)].shift())
  }
  if (picks.length < 5) return { picks: [], moodKey: 'custom', interpretation: null }

  // Rank 1 = the strongest mood fit across sources (never random).
  picks.sort((a, b) => Number(b._score || 0) - Number(a._score || 0))

  const moodKey = shuffled[0].moodKey || 'custom'
  const interpretation = healthy.find((result) => result.interpretation)?.interpretation || null
  return { picks, moodKey, interpretation }
}
