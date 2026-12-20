import test from 'node:test'
import assert from 'node:assert/strict'
import { diversityMeta, diversityWaivers, franchiseKey, selectDiverse } from './diversity.js'

function pick(id, overrides = {}) {
  const item = {
    id,
    title: id,
    medium: 'movie',
    year: 2000,
    ...overrides,
  }
  item._diversity = diversityMeta({ creator: overrides.creator || 'Creator A' }, item)
  return item
}

test('diversityMeta prefers verified creator, franchise and genre metadata', () => {
  const item = {
    title: 'Star Wars: Episode IV',
    year: 1977,
    _creator: 'George Lucas',
    _franchise: 'Star Wars Collection',
    _genres: ['Science Fiction', 'Adventure'],
  }
  const meta = diversityMeta({ creator: 'Someone Else', title: 'Wrong' }, item)
  assert.equal(meta.creator, 'george lucas')
  assert.equal(meta.franchise, 'star wars collection')
  assert.deepEqual(meta.genres, ['science fiction', 'adventure'])
  assert.equal(meta.year, 1977)
  assert.equal(meta.decade, 1970)
})

test('franchiseKey groups sequels and subtitles without merging unrelated titles', () => {
  assert.equal(franchiseKey('Star Wars: Episode IV - A New Hope'), 'star wars')
  assert.equal(franchiseKey('Dune: Part Two'), 'dune')
  assert.equal(franchiseKey('The Godfather Part II'), 'godfather')
  assert.equal(franchiseKey('Rocky II'), 'rocky')
  assert.equal(franchiseKey('Scream 2'), 'scream')
  assert.equal(franchiseKey('2001: A Space Odyssey'), '')
})

test('creator diversity caps one director when alternatives verified', () => {
  const pool = [
    pick('n1', { title: 'Following', year: 1998, creator: 'Christopher Nolan' }),
    pick('n2', { title: 'Memento', year: 2000, creator: 'Christopher Nolan' }),
    pick('n3', { title: 'Inception', year: 2010, creator: 'Christopher Nolan' }),
    pick('n4', { title: 'Interstellar', year: 2014, creator: 'Christopher Nolan' }),
    pick('n5', { title: 'Tenet', year: 2020, creator: 'Christopher Nolan' }),
    pick('o1', { title: 'Arrival', year: 2016, creator: 'Denis Villeneuve' }),
    pick('o2', { title: 'Heat', year: 1995, creator: 'Michael Mann' }),
    pick('o3', { title: 'Brazil', year: 1985, creator: 'Terry Gilliam' }),
  ]
  const chosen = selectDiverse(pool, null)
  assert.equal(chosen.length, 5)
  assert.equal(chosen.filter((item) => item._diversity.creator === 'christopher nolan').length, 2)
  assert.deepEqual(chosen.map((item) => item.id), ['n1', 'n2', 'o1', 'o2', 'o3'])
})

test('named artist, director or author waives only creator diversity', () => {
  const pool = [
    pick('n1', { creator: 'Christopher Nolan', year: 1998 }),
    pick('n2', { creator: 'Christopher Nolan', year: 2000 }),
    pick('n3', { creator: 'Christopher Nolan', year: 2010 }),
    pick('n4', { creator: 'Christopher Nolan', year: 2014 }),
    pick('n5', { creator: 'Christopher Nolan', year: 2020 }),
    pick('o1', { creator: 'Denis Villeneuve', year: 2016 }),
    pick('o2', { creator: 'Michael Mann', year: 1995 }),
    pick('o3', { creator: 'Terry Gilliam', year: 1985 }),
  ]
  const creatorOrder = ['n1', 'n2', 'n3', 'n4', 'n5']
  const cases = [
    { interpretation: { person: 'Christopher Nolan', personRole: 'director' }, creatorWaived: true, expected: creatorOrder },
    { interpretation: { person: 'Frank Herbert', personRole: 'author' }, creatorWaived: true, expected: creatorOrder },
    { interpretation: { artist: 'Taylor Swift' }, creatorWaived: true, expected: creatorOrder },
    // An actor request narrows the cast, not the directors: creator diversity still applies.
    { interpretation: { person: 'Tom Hanks', personRole: 'actor' }, creatorWaived: false, expected: ['n1', 'n2', 'o1', 'o2', 'o3'] },
  ]
  for (const { interpretation, creatorWaived, expected } of cases) {
    assert.equal(diversityWaivers(interpretation).creator, creatorWaived)
    const chosen = selectDiverse(pool, interpretation)
    assert.deepEqual(chosen.map((item) => item.id), expected)
  }
})

test('named title/franchise waives franchise diversity but not other dimensions', () => {
  const starWars = [
    pick('s1', { title: 'Star Wars: Episode IV', year: 1977, creator: 'Creator A' }),
    pick('s2', { title: 'Star Wars: Episode V', year: 1980, creator: 'Creator B' }),
    pick('s3', { title: 'Star Wars: Episode VI', year: 1983, creator: 'Creator C' }),
    pick('s4', { title: 'Star Wars: Episode I', year: 1999, creator: 'Creator D' }),
    pick('s5', { title: 'Star Wars: Episode II', year: 2002, creator: 'Creator E' }),
    pick('x1', { title: 'Alien', year: 1979, creator: 'Creator F' }),
    pick('x2', { title: 'Blade Runner', year: 1982, creator: 'Creator G' }),
    pick('x3', { title: 'The Matrix', year: 1999, creator: 'Creator H' }),
  ]
  assert.equal(diversityWaivers({ title: 'Star Wars' }).franchise, true)
  const titleRequest = selectDiverse(starWars, { title: 'Star Wars' })
  assert.deepEqual(titleRequest.map((item) => item.id), ['s1', 's2', 's3', 's4', 's5'])
  const defaultChosen = selectDiverse(starWars, null)
  assert.equal(defaultChosen.filter((item) => item._diversity.franchise === 'star wars').length, 2)
  assert.deepEqual(defaultChosen.map((item) => item.id), ['s1', 's2', 'x1', 'x2', 'x3'])
})

test('release diversity spreads years and decades when alternatives exist', () => {
  const sameYear = [
    pick('a1', { title: 'A1', year: 1999, creator: 'A' }),
    pick('a2', { title: 'A2', year: 1999, creator: 'B' }),
    pick('a3', { title: 'A3', year: 1999, creator: 'C' }),
    pick('a4', { title: 'A4', year: 1999, creator: 'D' }),
    pick('a5', { title: 'A5', year: 1999, creator: 'E' }),
    pick('b1', { title: 'B1', year: 2005, creator: 'F' }),
    pick('b2', { title: 'B2', year: 2012, creator: 'G' }),
    pick('b3', { title: 'B3', year: 2020, creator: 'H' }),
  ]
  const chosen = selectDiverse(sameYear, null)
  assert.equal(chosen.length, 5)
  assert.equal(chosen.filter((item) => item.year === 1999).length, 2)
  assert.deepEqual(chosen.map((item) => item.id), ['a1', 'a2', 'b1', 'b2', 'b3'])

  const sameDecade = [
    pick('d1', { title: 'D1', year: 1991, creator: 'A' }),
    pick('d2', { title: 'D2', year: 1993, creator: 'B' }),
    pick('d3', { title: 'D3', year: 1995, creator: 'C' }),
    pick('d4', { title: 'D4', year: 1997, creator: 'D' }),
    pick('e1', { title: 'E1', year: 2001, creator: 'E' }),
    pick('e2', { title: 'E2', year: 2004, creator: 'F' }),
    pick('e3', { title: 'E3', year: 2008, creator: 'G' }),
  ]
  const nineties = selectDiverse(sameDecade, null)
  assert.equal(nineties.filter((item) => item.year < 2000).length, 3)
  assert.equal(nineties.length, 5)
})

test('franchise diversity and genre diversity are enforced when alternatives exist', () => {
  const franchisePool = [
    pick('f1', { title: 'Star Wars: Episode IV', year: 1977, creator: 'A' }),
    pick('f2', { title: 'Star Wars: Episode V', year: 1980, creator: 'B' }),
    pick('f3', { title: 'Star Wars: Episode VI', year: 1983, creator: 'C' }),
    pick('f4', { title: 'Star Wars: Episode I', year: 1999, creator: 'D' }),
    pick('f5', { title: 'Star Wars: Episode II', year: 2002, creator: 'E' }),
    pick('x1', { title: 'Alien', year: 1979, creator: 'F' }),
    pick('x2', { title: 'Blade Runner', year: 1982, creator: 'G' }),
    pick('x3', { title: 'The Matrix', year: 1999, creator: 'H' }),
  ]
  const franchiseChosen = selectDiverse(franchisePool, null)
  assert.equal(franchiseChosen.filter((item) => item._diversity.franchise === 'star wars').length, 2)

  const genrePool = [
    pick('g1', { title: 'G1', year: 1991, creator: 'A', _genres: ['Horror'] }),
    pick('g2', { title: 'G2', year: 1993, creator: 'B', _genres: ['Horror'] }),
    pick('g3', { title: 'G3', year: 1995, creator: 'C', _genres: ['Horror'] }),
    pick('g4', { title: 'G4', year: 1997, creator: 'D', _genres: ['Horror'] }),
    pick('g5', { title: 'G5', year: 1999, creator: 'E', _genres: ['Horror'] }),
    pick('c1', { title: 'C1', year: 2001, creator: 'F', _genres: ['Comedy'] }),
    pick('c2', { title: 'C2', year: 2003, creator: 'G', _genres: ['Comedy'] }),
    pick('c3', { title: 'C3', year: 2005, creator: 'H', _genres: ['Comedy'] }),
  ]
  const chosen = selectDiverse(genrePool, null)
  assert.equal(chosen.filter((item) => item._diversity.genres.includes('horror')).length, 3)

  // Explicit genre direction is not diversified away.
  const horrorPool = [
    pick('h1', { title: 'H1', year: 1971, creator: 'A', _genres: ['Horror'] }),
    pick('h2', { title: 'H2', year: 1981, creator: 'B', _genres: ['Horror'] }),
    pick('h3', { title: 'H3', year: 1991, creator: 'C', _genres: ['Horror'] }),
    pick('h4', { title: 'H4', year: 2001, creator: 'D', _genres: ['Horror'] }),
    pick('h5', { title: 'H5', year: 2011, creator: 'E', _genres: ['Horror'] }),
    pick('h6', { title: 'H6', year: 2020, creator: 'F', _genres: ['Horror'] }),
  ]
  const horrorRequested = selectDiverse(horrorPool, { genres: ['Horror'] })
  assert.deepEqual(horrorRequested.map((item) => item.id), ['h1', 'h2', 'h3', 'h4', 'h5'])
})

test('relaxation still returns five when every verified pick shares the same creator', () => {
  const pool = ['n1', 'n2', 'n3', 'n4', 'n5'].map((id, index) =>
    pick(id, { year: 2000 + index, creator: 'Christopher Nolan' }))
  const chosen = selectDiverse(pool, null)
  assert.deepEqual(chosen.map((item) => item.id), ['n1', 'n2', 'n3', 'n4', 'n5'])
})
