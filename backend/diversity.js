/* =====================================================================
   VibePick — default diversity guardrails for verified nominations.

   The LLM is asked for variety in the nomination prompt (franchise,
   creator, era, genre and mainstream/lesser-known mix). This module adds
   a deterministic safety net over verified picks so a single creator,
   franchise, year or genre cannot fill all five when better-spread
   alternatives already verified.

   Explicitly narrowed requests only waive the dimension they name: a
   named artist or director/creator/author keeps plain creator order, and
   a named title/franchise/studio keeps plain franchise order — while
   other dimensions (eras, genres, directors of an actor's films) still
   apply. Five Christopher Nolan films or five Taylor Swift songs are
   exactly what was asked for. If strict guardrails leave fewer than five
   picks, the remaining picks are filled in original rank order so
   discovery never fails because of diversity. No extra LLM calls.
   ===================================================================== */

import { nameKey } from './text.js'

const MAX_PER_CREATOR = 2
const MAX_PER_FRANCHISE = 2
const MAX_PER_YEAR = 2
const MAX_PER_DECADE = 3
const MAX_PER_GENRE = 3

/**
 * Best-effort franchise/series stem from a title. Used only as a soft
 * grouping key inside one discovery (e.g. "Star Wars: Episode IV" and
 * "Star Wars: Episode V" -> "star wars"; "Dune: Part Two" -> "dune").
 */
export function franchiseKey(title) {
  const raw = String(title || '').trim().toLowerCase()
  if (!raw) return ''
  // Main series name before a colon or dash-led subtitle.
  let base = raw.split(/\s*[:\u2013\u2014]\s*|\s+-\s+/)[0] || raw
  base = base
    // "Part Two", "Chapter 2", "Vol. 3"…
    .replace(/\s+(?:part|chapter|episode|volume|vol\.?)\s+(?:[ivxlcdm]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b.*$/i, '')
    // Trailing sequel numbers / roman numerals: "Rocky II", "Scream 2".
    .replace(/\s+[ivxlcdm]+$/i, '')
    .replace(/\s+\d+$/, '')
  const key = nameKey(base)
  if (!key || key.length < 2 || /^\d+$/.test(key)) return ''
  return key
}

/** Internal metadata for diversity selection; stripped before responding. */
export function diversityMeta(entry, pick) {
  const year = Number(pick?.year || entry?.year) || null
  return {
    creator: nameKey(pick?._creator || pick?.artist || entry?.creator || ''),
    franchise: nameKey(pick?._franchise || '') || franchiseKey(pick?.title || entry?.title),
    year,
    decade: year ? Math.floor(year / 10) * 10 : null,
    genres: Array.isArray(pick?._genres)
      ? pick._genres.map((genre) => String(genre || '').toLowerCase()).filter(Boolean)
      : [],
  }
}

/**
 * Which diversity dimensions an explicitly narrowed request waives.
 * Naming an artist or an author/director/creator waives creator diversity;
 * naming a title/franchise/studio waives franchise diversity; a named era
 * waives the decade cap. Other dimensions still apply so, for example,
 * "Tom Hanks movies" can still vary directors and eras, and "Nolan films"
 * still spreads across release periods instead of repeating one year.
 */
export function diversityWaivers(interpretation) {
  const role = String(interpretation?.personRole || '').toLowerCase()
  return {
    creator: Boolean(interpretation?.artist || (interpretation?.person && role !== 'actor')),
    franchise: Boolean(interpretation?.title),
    decade: Boolean(interpretation?.decade),
  }
}

/**
 * Pick up to five verified items in original rank order, preferring a
 * varied set while hard guardrails fit, then relaxing in rank order if
 * the eligible pool cannot satisfy them.
 */
export function selectDiverse(picks, interpretation) {
  const pool = Array.isArray(picks) ? picks : []
  if (pool.length <= 5) return pool.slice(0, 5)

  const waivers = diversityWaivers(interpretation)
  const requestedGenres = new Set(
    (interpretation?.genres || []).map((genre) => String(genre || '').toLowerCase()).filter(Boolean)
  )
  const counts = {
    creator: new Map(),
    franchise: new Map(),
    year: new Map(),
    decade: new Map(),
    genre: new Map(),
  }
  const selected = []
  const skipped = []

  const memento = (pick) => pick._diversity || diversityMeta(null, pick)
  const bump = (map, key) => {
    if (key) map.set(key, (map.get(key) || 0) + 1)
  }

  const fits = (pick) => {
    const meta = memento(pick)
    if (!waivers.creator && meta.creator && (counts.creator.get(meta.creator) || 0) >= MAX_PER_CREATOR) return false
    if (!waivers.franchise && meta.franchise && (counts.franchise.get(meta.franchise) || 0) >= MAX_PER_FRANCHISE) return false
    if (meta.year && (counts.year.get(meta.year) || 0) >= MAX_PER_YEAR) return false
    if (!waivers.decade && meta.decade && (counts.decade.get(meta.decade) || 0) >= MAX_PER_DECADE) return false
    for (const genre of new Set(meta.genres)) {
      // Do not diversify away from a genre the user explicitly asked for.
      if (requestedGenres.has(genre)) continue
      if ((counts.genre.get(genre) || 0) >= MAX_PER_GENRE) return false
    }
    return true
  }

  const add = (pick) => {
    const meta = memento(pick)
    selected.push(pick)
    bump(counts.creator, meta.creator)
    bump(counts.franchise, meta.franchise)
    bump(counts.year, meta.year)
    bump(counts.decade, meta.decade)
    for (const genre of new Set(meta.genres)) bump(counts.genre, genre)
  }

  for (const pick of pool) {
    if (selected.length >= 5) break
    if (fits(pick)) add(pick)
    else skipped.push(pick)
  }
  // Relax only as far as needed: fill missing slots from skipped picks in
  // their original rank order so a valid five is still returned.
  for (const pick of skipped) {
    if (selected.length >= 5) break
    add(pick)
  }

  const order = new Map(pool.map((pick, index) => [pick, index]))
  selected.sort((a, b) => order.get(a) - order.get(b))
  return selected
}
