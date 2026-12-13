#!/usr/bin/env node
/*
 * Downloads the landing hero's daily-rotation poster pool into
 * frontend/public/hero/rotation/. Run it when you add or replace pool items:
 *
 *   node scripts/fetch-hero-posters.mjs
 *   node scripts/fetch-hero-posters.mjs --force   (re-download everything)
 *
 * Keys come from backend/.env (TMDB_API_KEY only). Books and audio art
 * come from Open Library and iTunes, both keyless. The script is a build-
 * time helper: the site itself never calls these APIs for the hero.
 *
 * Existing files are kept, so adding a new pool item only downloads that
 * item. Use --force when you want fresh artwork for titles already saved.
 *
 * Keep these lists in sync with frontend/src/heroRotation.ts.
 */

import { mkdir, readFile, writeFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = path.join(ROOT, 'frontend', 'public', 'hero', 'rotation')

async function env() {
  const file = path.join(ROOT, 'backend', '.env')
  if (!existsSync(file)) return {}
  const text = await readFile(file, 'utf8')
  return Object.fromEntries(
    text
      .split(/\r?\n/)
      .filter((line) => /^[A-Z0-9_]+=/.test(line))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
  )
}

const MOVIES = [
  ['toy-story-5', 'Toy Story 5', 2026],
  ['the-notebook', 'The Notebook', 2004],
  ['dune-part-two', 'Dune: Part Two', 2024],
  ['eeaao', 'Everything Everywhere All at Once', 2022],
  ['spirited-away', 'Spirited Away', 2001],
  ['la-la-land', 'La La Land', 2016],
  ['knives-out', 'Knives Out', 2019],
  ['grand-budapest', 'The Grand Budapest Hotel', 2014],
  ['paddington-2', 'Paddington 2', 2017],
  ['arrival', 'Arrival', 2016],
  ['top-gun-maverick', 'Top Gun: Maverick', 2022],
  ['before-sunrise', 'Before Sunrise', 1995],
  ['fury-road', 'Mad Max: Fury Road', 2015],
  ['spider-verse', 'Spider-Man: Into the Spider-Verse', 2018],
  ['star-wars', 'Star Wars', 1977],
  ['lion-king', 'The Lion King', 1994],
  ['beauty-and-the-beast', 'Beauty and the Beast', 1991],
  ['aladdin', 'Aladdin', 1992],
  ['frozen', 'Frozen', 2013],
  ['roma', 'Roma', 2018],
  ['the-irishman', 'The Irishman', 2019],
  ['coda', 'CODA', 2021],
  ['glass-onion', 'Glass Onion: A Knives Out Mystery', 2022],
  ['the-odyssey', 'The Odyssey', 2026],
  ['spider-man-brand-new-day', 'Spider-Man: Brand New Day', 2026],
  ['hunger-games-sunrise', 'The Hunger Games: Sunrise on the Reaping', 2026],
  ['super-mario-galaxy', 'The Super Mario Galaxy Movie', 2026],
  ['mandalorian-and-grogu', 'The Mandalorian and Grogu', 2026],
  ['moana-2026', 'Moana', 2026],
  ['project-hail-mary', 'Project Hail Mary', 2026],
]

const TV = [
  ['house-of-the-dragon', 'House of the Dragon', 2022],
  ['severance', 'Severance', 2022],
  ['the-bear', 'The Bear', 2022],
  ['shogun', 'Shogun', 2024],
  ['stranger-things', 'Stranger Things', 2016],
  ['the-last-of-us', 'The Last of Us', 2023],
  ['succession', 'Succession', 2018],
  ['ted-lasso', 'Ted Lasso', 2020],
  ['fleabag', 'Fleabag', 2016],
  ['the-white-lotus', 'The White Lotus', 2021],
  ['breaking-bad', 'Breaking Bad', 2008],
  ['chernobyl', 'Chernobyl', 2019],
  ['arcane', 'Arcane', 2021],
  ['friends', 'Friends', 1994],
  ['the-studio', 'The Studio', 2025],
  ['adolescence', 'Adolescence', 2025],
  ['cape-fear', 'Cape Fear', 2026],
  ['blade-runner-2099', 'Blade Runner 2099', 2026],
  ['scrubs-2026', 'Scrubs', 2026],
]

const BOOKS = [
  ['evelyn-hugo', 'The Seven Husbands of Evelyn Hugo', 'Taylor Jenkins Reid'],
  ['project-hail-mary', 'Project Hail Mary', 'Andy Weir'],
  ['tomorrow-and-tomorrow', 'Tomorrow, and Tomorrow, and Tomorrow', 'Gabrielle Zevin'],
  ['the-midnight-library', 'The Midnight Library', 'Matt Haig'],
  ['normal-people', 'Normal People', 'Sally Rooney'],
  ['klara-and-the-sun', 'Klara and the Sun', 'Kazuo Ishiguro'],
  ['piranesi', 'Piranesi', 'Susanna Clarke'],
  ['circe', 'Circe', 'Madeline Miller'],
  ['song-of-achilles', 'The Song of Achilles', 'Madeline Miller'],
  ['educated', 'Educated', 'Tara Westover'],
  ['the-secret-history', 'The Secret History', 'Donna Tartt'],
  ['lessons-in-chemistry', 'Lessons in Chemistry', 'Bonnie Garmus'],
  ['1984', '1984', 'George Orwell', '9780451524935'],
  ['pride-and-prejudice', 'Pride and Prejudice', 'Jane Austen', '9780141439518'],
  ['the-hobbit', 'The Hobbit', 'J.R.R. Tolkien'],
  ['harry-potter-stone', "Harry Potter and the Philosopher's Stone", 'J.K. Rowling', '9781408855652'],
  ['fourth-wing', 'Fourth Wing', 'Rebecca Yarros'],
  ['the-housemaid', 'The Housemaid', 'Freida McFadden'],
  ['acotar', 'A Court of Thorns and Roses', 'Sarah J. Maas'],
  ['let-them-theory', 'The Let Them Theory', 'Mel Robbins', '9781401971373'],
]

const ALBUMS = [
  ['1989-taylors-version', '1989 (Taylor\u2019s Version)', 'Taylor Swift'],
  ['random-access-memories', 'Random Access Memories', 'Daft Punk'],
  ['rumours', 'Rumours', 'Fleetwood Mac'],
  ['sos', 'SOS', 'SZA'],
  ['good-kid-maad-city', 'good kid, m.A.A.d city', 'Kendrick Lamar'],
  ['thriller', 'Thriller', 'Michael Jackson'],
  ['after-hours', 'After Hours', 'The Weeknd'],
  ['melodrama', 'Melodrama', 'Lorde'],
  ['back-to-black', 'Back to Black', 'Amy Winehouse'],
  ['abbey-road', 'Abbey Road', 'The Beatles'],
  ['miseducation', 'The Miseducation of Lauryn Hill', 'Lauryn Hill'],
  ['the-art-of-loving', 'The Art of Loving', 'Olivia Dean'],
  ['hit-me-hard-and-soft', 'HIT ME HARD AND SOFT', 'Billie Eilish'],
  ['short-n-sweet', "Short n' Sweet", 'Sabrina Carpenter'],
  ['midwest-princess', 'The Rise and Fall of a Midwest Princess', 'Chappell Roan'],
  ['guts', 'GUTS', 'Olivia Rodrigo'],
  ['olivia-rodrigo-2026', 'you seem pretty sad for a girl so in love', 'Olivia Rodrigo'],
  ['wuthering-heights', 'Wuthering Heights', 'Charli xcx'],
]

const PODCASTS = [
  ['jay-shetty', 'On Purpose with Jay Shetty', 'Jay Shetty'],
  ['the-daily', 'The Daily', 'The New York Times'],
  ['huberman-lab', 'Huberman Lab', 'Scicomm Media'],
  ['serial', 'Serial', 'Serial Productions'],
  ['radiolab', 'Radiolab', 'WNYC Studios'],
  ['stuff-you-should-know', 'Stuff You Should Know', 'iHeartPodcasts'],
  ['99-percent-invisible', '99% Invisible', 'Roman Mars'],
  ['freakonomics-radio', 'Freakonomics Radio', 'Freakonomics Radio Network'],
  ['hidden-brain', 'Hidden Brain', 'Hidden Brain Media'],
  ['smartless', 'SmartLess', 'SmartLess Media'],
  ['diary-of-a-ceo', 'The Diary of a CEO with Steven Bartlett', 'DOAC'],
  ['call-her-daddy', 'Call Her Daddy', 'Alex Cooper'],
  ['crime-junkie', 'Crime Junkie', 'Audiochuck'],
  ['conan-needs-a-friend', "Conan O'Brien Needs A Friend", 'Team Coco'],
]

function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

async function getJson(url, headers = {}) {
  const response = await fetch(url, { headers })
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
  return response.json()
}

async function save(slug, buffer) {
  if (!buffer || buffer.length < 12_000) throw new Error(`image too small (${buffer?.length ?? 0} bytes)`)
  const file = path.join(OUT_DIR, `${slug}.jpg`)
  await writeFile(file, buffer)
  const { size } = await stat(file)
  return `${(size / 1024).toFixed(0)}KB`
}

async function download(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`image HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

/** Network hiccups are common with public APIs; retry each item a few times. */
async function attempt(run, tries = 3) {
  let last
  for (let i = 0; i < tries; i += 1) {
    try {
      return await run()
    } catch (error) {
      last = error
      if (i < tries - 1) await new Promise((resolve) => setTimeout(resolve, 400 * (i + 1)))
    }
  }
  throw last
}

async function tmdb(key, medium, title, year) {
  const endpoint = medium === 'movie' ? 'movie' : 'tv'
  const search = await getJson(
    `https://api.themoviedb.org/3/search/${endpoint}?query=${encodeURIComponent(title)}&include_adult=false`,
    { Authorization: `Bearer ${key}` },
  )
  const wanted = normalize(title)
  const candidates = (search.results || []).filter((item) => {
    const name = normalize(item.title || item.name)
    const date = String(item.release_date || item.first_air_date || '')
    return name === wanted && (!year || Math.abs(Number(date.slice(0, 4)) - year) <= 1) && item.poster_path
  })
  candidates.sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
  if (!candidates.length) throw new Error('no exact TMDB match with poster')
  const poster = candidates[0].poster_path
  return { url: `https://image.tmdb.org/t/p/w342${poster}`, name: candidates[0].title || candidates[0].name }
}

async function book(title, author, isbn) {
  if (isbn) return { url: `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`, name: title }
  const search = await getJson(
    `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&limit=8`,
  )
  const wanted = normalize(title)
  const doc = (search.docs || []).find(
    (item) =>
      normalize(item.title) === wanted &&
      (item.author_name || []).some((name) => normalize(name).includes(normalize(author))),
  )
  const cover = doc?.cover_i || (search.docs || []).find((item) => item.cover_i)?.cover_i
  if (!cover) throw new Error('no Open Library cover')
  return { url: `https://covers.openlibrary.org/b/id/${cover}-L.jpg`, name: doc?.title || title }
}

async function itunes(term, entity, wantedTitle, wantedArtist, requireArtist) {
  const search = await getJson(
    `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=${entity}&limit=50&country=US`,
  )
  const wanted = normalize(wantedTitle)
  const artist = normalize(wantedArtist)
  const candidates = (search.results || [])
    .filter((item) => item.artworkUrl100)
    .map((item) => {
      const name = normalize(item.collectionName || item.trackName)
      const creator = normalize(item.artistName)
      let score = 100
      if (name === wanted) score = 0
      else if (name.startsWith(wanted)) {
        score = /(deluxe|remix|live|edition|version|anniversary|expanded|bonus|single|ep|soundtrack|b sides|remaster)/.test(name)
          ? 30
          : 10
      }
      if (artist && creator.includes(artist)) score -= 1
      return { item, score }
    })
    .filter(({ item, score }) => {
      if (score >= 100) return false
      if (requireArtist && artist) return normalize(item.artistName).includes(artist)
      return true
    })
  candidates.sort((a, b) => a.score - b.score)
  if (!candidates.length) throw new Error(`no iTunes ${entity} match`)
  const artwork = candidates[0].item.artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/, '/600x600bb.$1')
  return { url: artwork, name: candidates[0].item.collectionName }
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const keys = await env()
  if (!keys.TMDB_API_KEY) throw new Error('TMDB_API_KEY missing from backend/.env')
  const force = process.argv.includes('--force')

  const jobs = []
  for (const [slug, title, year] of MOVIES) {
    jobs.push({ slug: `movie-${slug}`, label: `movie: ${title}`, run: () => tmdb(keys.TMDB_API_KEY, 'movie', title, year) })
  }
  for (const [slug, title, year] of TV) {
    jobs.push({ slug: `tv-${slug}`, label: `tv: ${title}`, run: () => tmdb(keys.TMDB_API_KEY, 'tv', title, year) })
  }
  for (const [slug, title, author, isbn] of BOOKS) {
    jobs.push({ slug: `book-${slug}`, label: `book: ${title}`, run: () => book(title, author, isbn) })
  }
  for (const [slug, title, artist] of ALBUMS) {
    jobs.push({ slug: `album-${slug}`, label: `album: ${title}`, run: () => itunes(`${title} ${artist}`, 'album', title, artist, true) })
  }
  for (const [slug, title, artist] of PODCASTS) {
    jobs.push({ slug: `podcast-${slug}`, label: `podcast: ${title}`, run: () => itunes(title, 'podcast', title, artist, false) })
  }

  let failures = 0
  for (const job of jobs) {
    const existing = path.join(OUT_DIR, `${job.slug}.jpg`)
    if (!force && existsSync(existing)) {
      const { size } = await stat(existing)
      if (size >= 12_000) {
        console.log(`ok   ${job.slug.padEnd(34)} ${(size / 1024).toFixed(0).padStart(5)}KB  already present`)
        continue
      }
    }
    try {
      const result = await attempt(async () => {
        const found = await job.run()
        return { size: await save(job.slug, await download(found.url)), name: found.name }
      })
      console.log(`ok   ${job.slug.padEnd(34)} ${result.size.padStart(6)}  ${result.name}`)
    } catch (error) {
      failures += 1
      console.log(`FAIL ${job.slug.padEnd(34)}        ${error.message}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 120))
  }

  console.log(`\n${jobs.length - failures}/${jobs.length} saved to ${path.relative(ROOT, OUT_DIR)}`)
  if (failures) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
