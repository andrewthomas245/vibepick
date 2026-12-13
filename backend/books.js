/* =====================================================================
   VibePick discovery engine — books via Open Library (phase 2, chunk 2)

   Same architecture as movies/TV: the interpreted intent steers, a
   deterministic scorer ranks, rank 1 first. Books have no genre
   taxonomy though — Open Library is organized by SUBJECT tags — so:

   - preset moods map to hand-verified subject shelves ("cozy" is
     Legends & Lattes country, "philosophy" is Meditations country);
   - custom moods translate the interpreted primary GENRE into a
     subject shelf (Romance -> "love stories"), with interpreted
     keywords as a scoring bonus — keywords-as-subject proved too thin
     to gate on ("breakup" returns divorce pamphlets and a paper about
     orbital debris);
   - unmappable genres flip the funnel: the first keyword becomes the
     gate, mirroring the TV romance fix.

   Open Library is keyless; ratings are sparse and soft (a handful of
   readers), so they nudge instead of gate. Artwork and a real page
   count are the hard requirements.
   ===================================================================== */

import { interpretMood } from './interpret.js'
import { sanitizeCustomMood } from './sanitize.js'
import { PALETTES } from './engine.js'
import { weatherProfile } from './weather.js'

const OL_BASE = 'https://openlibrary.org'
const OL_COVER_BASE = 'https://covers.openlibrary.org/b/id'
const MAX_PAGE = 4
const PAGE_LIMIT = 20
const MIN_PAGES = 60          // filters pamphlets and slide decks

const SEARCH_FIELDS = [
  'key', 'title', 'author_name', 'first_publish_year', 'cover_i',
  'subject', 'number_of_pages_median', 'ratings_average', 'ratings_count',
  'edition_count',
].join(',')

/** Hand-verified subject shelves (probed against live data). */
const BOOK_SUBJECTS = {
  tired: ['cozy', 'humor'],
  happy: ['humor', 'cozy'],
  down: ['cozy', 'hopeful'],
  curious: ['philosophy', 'science fiction', 'mystery'],
  energetic: ['thrillers', 'adventure', 'mystery'],
  romantic: ['love stories', 'romance'],
}

/** Interpreted genre -> subject shelf. Unmapped names flip the funnel. */
const BOOK_SUBJECT_BY_GENRE = {
  'Romance': 'love stories', 'Comedy': 'humor', 'Thriller': 'thrillers',
  'Mystery': 'mystery', 'Science Fiction': 'science fiction',
  'Fantasy': 'fantasy', 'Adventure': 'adventure', 'Action': 'adventure',
  'History': 'history', 'War': 'war', 'Drama': 'fiction', 'Family': 'cozy',
}

// Low-effort moods stick to English (mirrors the movie/TV rule).
const ENGLISH_ONLY_MOODS = new Set(['tired', 'happy', 'down', 'romantic'])

/* ---------------------------------------------------------------- helpers */

async function olSearch(subject, page, englishOnly) {
  const url = new URL(`${OL_BASE}/search.json`)
  url.searchParams.set('subject', subject)
  url.searchParams.set('fields', SEARCH_FIELDS)
  url.searchParams.set('limit', String(PAGE_LIMIT))
  url.searchParams.set('page', String(page))
  if (englishOnly) url.searchParams.set('language', 'eng')
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error(`Open Library ${response.status}`)
  const data = await response.json()
  return Array.isArray(data.docs) ? data.docs : []
}

/** A doc is usable when it's a real book we can render as a card. */
function isUsable(doc) {
  return String(doc.title || '') &&
    Array.isArray(doc.author_name) && doc.author_name[0] &&
    doc.cover_i &&
    Number(doc.number_of_pages_median || 0) >= MIN_PAGES
}

/** Loose subject matching, tolerant of case and simple plurals. */
const tokensOf = (text) => String(text).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
const tokenEq = (a, b) => {
  const strip = (t) => t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t
  return strip(a) === strip(b)
}
function subjectMatches(docSubjects, wanted) {
  const want = tokensOf(wanted)
  if (!want.length) return false
  const have = tokensOf((docSubjects || []).join(' '))
  return want.every((token) => have.some((other) => tokenEq(token, other)))
}

/* --------------------------------------------------------------- discovery */

export async function discoverBooks(options) {
  const { mood, customMood, weather, exclude } = options
  const weatherShelves = weatherProfile(weather).bookSubjects
  let moodKey = ['tired', 'happy', 'down', 'curious', 'energetic', 'romantic'].includes(mood) ? mood : 'custom'
  let interpretation = null

  let gateSubjects = null    // ordered: [primary, ...supporting]
  let bonusKeywords = []     // interpreted keywords -> scoring bonus

  if (moodKey === 'custom') {
    const phrase = sanitizeCustomMood(customMood)
    if (!phrase) return { picks: [], moodKey, interpretation: null }
    interpretation = await interpretMood(phrase)
    if (interpretation) {
      moodKey = interpretation.baseMood
      bonusKeywords = interpretation.keywords
      const primary = interpretation.genres[0]
      const shelf = BOOK_SUBJECT_BY_GENRE[primary]
      if (shelf) {
        gateSubjects = [shelf]
        // Supporting genres map to bonus subjects.
        for (const genre of interpretation.genres.slice(1)) {
          const mapped = BOOK_SUBJECT_BY_GENRE[genre]
          if (mapped && !gateSubjects.includes(mapped)) gateSubjects.push(mapped)
        }
      } else if (interpretation.keywords.length) {
        // Inverted funnel: no genre shelf exists, the first keyword
        // becomes the gate; the rest join as supporting shelves.
        gateSubjects = interpretation.keywords.slice(0, 2)
      } else {
        gateSubjects = BOOK_SUBJECTS[moodKey] || null
      }
    } else {
      // No LLM: mine the phrase's own words as subjects.
      gateSubjects = sanitizeCustomMood(customMood)
        .toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 4)
        .slice(0, 3)
    }
  } else {
    gateSubjects = BOOK_SUBJECTS[moodKey]
  }

  if (!gateSubjects || !gateSubjects.length) gateSubjects = BOOK_SUBJECTS[moodKey] || ['fiction']
  const englishOnly = ENGLISH_ONLY_MOODS.has(moodKey)

  // Search the primary shelf on a random page (the draw mechanic),
  // widening down the shelf list only when the pool runs thin.
  let candidates = []
  for (const subject of gateSubjects.slice(0, 3)) {
    try {
      const docs = await olSearch(subject, 1 + Math.floor(Math.random() * MAX_PAGE), englishOnly)
      const byKey = new Map()
      for (const doc of [...candidates, ...docs]) byKey.set(doc.key, doc)
      candidates = [...byKey.values()]
      if (candidates.filter(isUsable).length >= 5) break
    } catch { /* best-effort shelf */ }
  }

  if (!candidates.length) return { picks: [], moodKey, interpretation }

  const excluded = new Set(exclude || [])
  const gate = gateSubjects[0]
  const otherGates = gateSubjects.slice(1)

  const scored = candidates
    .filter(isUsable)
    .map((doc) => {
      const primaryMatch = subjectMatches(doc.subject, gate) ? 3 : 0
      const otherMatch = otherGates.filter((subject) => subjectMatches(doc.subject, subject)).length
      const keywordBonus = bonusKeywords.some((keyword) => subjectMatches(doc.subject, keyword)) ? 1.5 : 0
      const weatherBonus = weatherShelves.some((subject) => subjectMatches(doc.subject, subject)) ? 1 : 0
      const rating = doc.ratings_count >= 3 && Number.isFinite(doc.ratings_average) ? doc.ratings_average : 0
      const editions = Number.isFinite(doc.edition_count) ? doc.edition_count : 1
      const score = primaryMatch * 3 + otherMatch * 1 + keywordBonus + weatherBonus +
        rating * 0.6 + Math.log10(Math.max(1, editions)) * 0.3 + Math.random() * 0.5
      return { doc, score }
    })
    .sort((a, b) => b.score - a.score)

  const seen = new Set()
  const picks = []
  for (const { doc, score } of scored) {
    const id = `ol-book-${String(doc.key || '').split('/').pop()}`
    if (!id.endsWith('W') || excluded.has(id) || seen.has(doc.key)) continue
    seen.add(doc.key)
    const pages = Number(doc.number_of_pages_median) || null
    picks.push({
      id,
      title: String(doc.title),
      medium: 'book',
      year: Number(doc.first_publish_year) || null,
      meta: pages ? `${pages} pages` : 'Open Library pick',
      rating: doc.ratings_count >= 3 && Number.isFinite(doc.ratings_average)
        ? Math.round(doc.ratings_average * 10) / 10
        : 0,
      why: '',          // filled by the card-copy generator
      blurb: '',        // filled from the work description below
      image: doc.cover_i ? `${OL_COVER_BASE}/${doc.cover_i}-L.jpg` : null,
      vibes: [moodKey],
      emoji: '📖',
      p1: (PALETTES[moodKey] || PALETTES.custom)[0],
      p2: (PALETTES[moodKey] || PALETTES.custom)[1],
      _score: score,    // for surprise's cross-source ranking; the route strips it
    })
    if (picks.length >= 5) break
  }

  // Real descriptions ground the card copy (and the no-LLM fallback).
  const descriptions = await Promise.allSettled(picks.map(async (pick) => {
    const response = await fetch(`${OL_BASE}/works/${pick.id.replace('ol-book-', '')}.json`, {
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return ''
    const work = await response.json()
    const description = typeof work.description === 'string'
      ? work.description
      : String(work.description?.value || '')
    return description.replace(/\r/g, '').trim()
  }))
  descriptions.forEach((result, index) => {
    const text = result.status === 'fulfilled' ? result.value.slice(0, 400) : ''
    if (text) picks[index].blurb = text
    else if (!picks[index].blurb) {
      picks[index].blurb = `From Open Library's "${gate}" shelf${picks[index].year ? `, first published ${picks[index].year}` : ''}.`
    }
  })

  return { picks, moodKey, interpretation }
}
