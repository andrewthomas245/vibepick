/* =====================================================================
   VibePick discovery — books, nomination-first via Open Library.

   The LLM nominates ranked books (title + author + card copy); every
   nomination is verified on Open Library by title AND author with a
   real cover and page count. Unverified nominations are discarded and
   the next verified one moves up. Constraints (exclusions, era,
   language, calm shelves) are applied to the catalogue metadata.
   ===================================================================== */

import { runDiscovery } from './pipeline.js'
import { nameKey, nameContainsTokens, titleMatchScore } from './text.js'
import { VibePickError } from './errors.js'

const OL_BASE = 'https://openlibrary.org'
const OL_COVER_BASE = 'https://covers.openlibrary.org/b/id'
const MIN_PAGES = 40
const CACHE_TTL = 30 * 60 * 1000

const SEARCH_FIELDS = [
  'key', 'title', 'author_name', 'first_publish_year', 'cover_i',
  'subject', 'number_of_pages_median', 'ratings_average', 'ratings_count',
  'edition_count', 'language',
].join(',')

const LANG_MAP = {
  en: 'eng', ko: 'kor', ja: 'jpn', fr: 'fre', es: 'spa', hi: 'hin',
  it: 'ita', de: 'ger', zh: 'chi', pt: 'por', ru: 'rus', th: 'tha',
  sv: 'swe', da: 'dan', nl: 'dut', ar: 'ara', tr: 'tur', vi: 'vie',
  id: 'ind', pl: 'pol',
}

const searchCache = new Map()
const workCache = new Map()

async function olTitleSearch(title) {
  const key = nameKey(title)
  const cached = searchCache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.docs
  const url = new URL(`${OL_BASE}/search.json`)
  url.searchParams.set('title', title)
  url.searchParams.set('fields', SEARCH_FIELDS)
  url.searchParams.set('limit', '30')
  let response
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  } catch (error) {
    throw new VibePickError('catalog_unavailable', `Open Library request failed: ${error?.message || String(error)}`, {
      service: 'openlibrary',
    })
  }
  if (!response.ok) {
    throw new VibePickError('catalog_unavailable', `Open Library returned ${response.status}`, {
      service: 'openlibrary',
      status: response.status,
    })
  }
  let data
  try {
    data = await response.json()
  } catch {
    throw new VibePickError('catalog_unavailable', 'Open Library returned an invalid response', {
      service: 'openlibrary',
    })
  }
  const docs = Array.isArray(data.docs) ? data.docs : []
  if (searchCache.size > 500) searchCache.clear()
  searchCache.set(key, { at: Date.now(), docs })
  return docs
}

async function olWorkDescription(workId) {
  const cached = workCache.get(workId)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.text
  let text = ''
  try {
    const response = await fetch(`${OL_BASE}/works/${workId}.json`, { signal: AbortSignal.timeout(8000) })
    if (response.ok) {
      const work = await response.json()
      const description = typeof work.description === 'string'
        ? work.description
        : String(work.description?.value || '')
      text = description.replace(/\r/g, '').trim().slice(0, 400)
    }
  } catch { text = '' }
  if (workCache.size > 500) workCache.clear()
  workCache.set(workId, { at: Date.now(), text })
  return text
}

function isUsable(doc) {
  return Boolean(
    String(doc.title || '') &&
    Array.isArray(doc.author_name) && doc.author_name[0] &&
    doc.cover_i &&
    Number(doc.number_of_pages_median || 0) >= MIN_PAGES
  )
}

function authorMatches(doc, creator, person) {
  const wanted = creator || person
  if (!wanted) return true
  const authors = Array.isArray(doc.author_name) ? doc.author_name : []
  if (!authors.length) return false
  const wantedKey = nameKey(wanted)
  const wantedTokens = wantedKey.split(' ').filter(Boolean)
  const wantedLast = wantedTokens[wantedTokens.length - 1]
  return authors.some((author) => {
    const key = nameKey(author)
    if (!key) return false
    if (key === wantedKey || nameContainsTokens(author, wanted) || nameContainsTokens(wanted, author)) return true
    const tokens = key.split(' ').filter(Boolean)
    // Middle initials / full-name variants: surname token must match.
    return wantedLast && wantedLast.length > 2 && tokens.includes(wantedLast)
  })
}

const AVOID_SUBJECTS = {
  'Horror': ['horror', 'ghost', 'haunted', 'monster'],
  'Thriller': ['thriller', 'suspense'],
  'Crime': ['crime', 'murder', 'detective'],
  'War': ['war', 'battle'],
  'Action': ['action'],
  'Mystery': ['mystery', 'detective'],
  'Romance': ['romance', 'love stories'],
  'Fantasy': ['fantasy', 'magic'],
  'Drama': ['drama'],
}
const CALM_FORBIDDEN = ['horror', 'thriller', 'crime', 'murder', 'war', 'violence', 'suspense', 'detective']
const wordRegex = (words) => new RegExp(`\\b(${words.join('|')})\\b`, 'i')

export async function verifyBook(nomination, ctx) {
  const docs = await olTitleSearch(nomination.title)
  const interp = ctx.interpretation || null
  const candidates = docs
    .filter(isUsable)
    .filter((doc) => titleMatchScore(doc.title, nomination.title) > 0)
    .filter((doc) => authorMatches(doc, nomination.creator, interp?.person))
    .filter((doc) => !(interp?.excludeTitles || []).some((term) => {
      const hay = nameKey(doc.title)
      const key = nameKey(term)
      return key && hay.includes(key)
    }))
  if (!candidates.length) return null

  const scored = candidates.map((doc) => {
    const score = titleMatchScore(doc.title, nomination.title) * 10 +
      (nomination.year && doc.first_publish_year
        ? -Math.min(Math.abs(nomination.year - doc.first_publish_year), 10) * 0.1
        : 0) +
      Math.min((Number(doc.edition_count) || 0) / 100, 0.5)
    return { doc, score }
  }).sort((a, b) => b.score - a.score)

  const doc = scored[0].doc
  const subjects = (Array.isArray(doc.subject) ? doc.subject : []).map((subject) => String(subject).toLowerCase())
  const subjectText = subjects.join(' ')
  const year = Number(doc.first_publish_year) || null

  let titleMatch = true
  if (interp) {
    if (interp.similarTo) {
      const seedKey = nameKey(interp.similarTo)
      if (seedKey) {
        const authorKey = nameKey((doc.author_name || []).join(' '))
        const titleKey = nameKey(doc.title)
        const seriesSubject = nameKey(subjectText)
        if (titleKey.includes(seedKey) || authorKey.includes(seedKey) || seriesSubject.includes(seedKey)) {
          return null
        }
      }
    }
    if (interp.calm) {
      if (wordRegex(CALM_FORBIDDEN).test(subjectText)) return null
    } else if (interp.avoid?.length) {
      const forbidden = interp.avoid.flatMap((genre) => AVOID_SUBJECTS[genre] || [])
      if (forbidden.length && wordRegex([...new Set(forbidden)]).test(subjectText)) return null
    }
    if (interp.decade) {
      if (!year || year < interp.decade || year > interp.decade + 9) return null
    }
    if (interp.language) {
      const code = LANG_MAP[interp.language.toLowerCase()] || interp.language.toLowerCase()
      const langs = (Array.isArray(doc.language) ? doc.language : []).map((entry) => String(entry).toLowerCase())
      if (langs.length && !langs.includes(code)) return null
    }
    if (interp.title) {
      titleMatch = titleMatchScore(doc.title, interp.title) > 0 || nameKey(doc.title).includes(nameKey(interp.title))
    }
  }

  const workId = String(doc.key || '').split('/').pop()
  let blurb = nomination.blurb || ''
  if (!blurb) blurb = await olWorkDescription(workId)
  const pages = Number(doc.number_of_pages_median) || null
  const pick = {
    id: `ol-book-${workId}`,
    title: String(doc.title),
    medium: 'book',
    year,
    meta: pages ? `${pages} pages` : 'Open Library pick',
    rating: doc.ratings_count >= 3 && Number.isFinite(doc.ratings_average)
      ? Math.round(doc.ratings_average * 10) / 10
      : 0,
    tagline: nomination.tagline || nomination.why || '',
    blurb: blurb || `From Open Library's${subjects[0] ? ` ${subjects[0]}` : ' book'} shelves.`,
    image: `${OL_COVER_BASE}/${doc.cover_i}-L.jpg`,
  }
  if (interp?.title) pick._titleMatch = titleMatch
  const primaryAuthor = Array.isArray(doc.author_name)
    ? String(doc.author_name[0] || '').trim()
    : ''
  if (primaryAuthor) pick._creator = primaryAuthor
  return pick
}

export async function discoverBooks(options) {
  return runDiscovery({
    medium: 'book',
    options,
    verify: verifyBook,
    count: 8,
  })
}
