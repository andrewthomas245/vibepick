/* =====================================================================
   VibePick discovery — Surprise Me, nomination-first across media.

   The LLM receives one ranked shortlist request covering a mix of
   media types (one music format only — albums and songs never mix).
   Each nomination is verified by its own medium's catalogue verifier;
   unverified entries are discarded and verified ones move up, with a
   cap of three per medium so the final five are always a genuine mix
   of at least two media types.
   ===================================================================== */

import { runDiscovery } from './pipeline.js'
import { verifyMoviesTv } from './engine.js'
import { verifyBook } from './books.js'
import { verifyPodcast } from './podcasts.js'
import { verifyMusic } from './music.js'

async function verifySurprise(nomination, ctx) {
  const medium = nomination.medium
  if (medium === 'movie' || medium === 'tv') {
    return verifyMoviesTv(nomination, { ...ctx, medium })
  }
  if (medium === 'book') return verifyBook(nomination, { ...ctx, medium: 'book' })
  if (medium === 'podcast') return verifyPodcast(nomination, { ...ctx, medium: 'podcast' })
  if (medium === 'album' || medium === 'song') {
    if (ctx.format && medium !== ctx.format) return null
    return verifyMusic(nomination, { ...ctx, medium, format: medium })
  }
  return null
}

export async function discoverSurprise(options) {
  const musicFormat = Math.random() < 0.5 ? 'album' : 'song'
  return runDiscovery({
    medium: 'surprise',
    format: musicFormat,
    options,
    verify: verifySurprise,
    count: 10,
    maxPerMedium: 3,
  })
}
