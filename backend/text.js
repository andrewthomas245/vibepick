/* Small shared text helpers for matching nominations to catalogue entries. */

/** Normalized lookup key: lowercase, accent-free, "the" ignored, spaces only. */
export function nameKey(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the /, '')
}

export function tokensOf(value) {
  return nameKey(value).split(' ').filter(Boolean)
}

/** Contiguous token match: "The Beatles" ~ "Beatles", "Queen" ≠ "Queens…". */
export function nameContainsTokens(candidate, requested) {
  let a = tokensOf(candidate)
  let b = tokensOf(requested)
  if (a[0] === 'the') a = a.slice(1)
  if (b[0] === 'the') b = b.slice(1)
  if (!a.length || !b.length) return false
  for (let i = 0; i <= a.length - b.length; i++) {
    if (b.every((token, j) => a[i + j] === token)) return true
  }
  return false
}

/** 3 = exact, 2 = prefix/subtitle variant, 1 = contains/token subset, 0 = no match. */
export function titleMatchScore(candidate, nominated) {
  const a = nameKey(candidate)
  const b = nameKey(nominated)
  if (!a || !b) return 0
  if (a === b) return 3
  if (a.startsWith(b) || b.startsWith(a)) return 2
  if (a.includes(b) || b.includes(a)) return 1
  const at = a.split(' ')
  const bt = b.split(' ')
  if (bt.every((token) => at.includes(token)) || at.every((token) => bt.includes(token))) return 1
  return 0
}

/** Share a meaningful token (surname, band word) between two names. */
export function namesOverlap(a, b) {
  const ignored = new Set(['the', 'and', 'of', 'jr', 'sr', 'dr', 'mr', 'mrs', 'ms', 'presents', 'pictures', 'studios', 'studio', 'productions', 'network', 'entertainment'])
  const at = tokensOf(a).filter((token) => !ignored.has(token) && token.length > 1)
  const bt = tokensOf(b).filter((token) => !ignored.has(token) && token.length > 1)
  if (!at.length || !bt.length) return false
  return at.some((token) => bt.includes(token))
}
