/* =====================================================================
   VibePick — city search

   Two layers: the bundled list answers instantly (and offline), and the
   backend's Open-Meteo geocoder covers everywhere else. Results are
   merged with local first, then remote, deduped by city + country.
   ===================================================================== */

import type { CityOption } from './types'
import { CITIES } from './data/catalog'

const remoteCache = new Map<string, CityOption[]>()

const keyOf = (city: CityOption) =>
  `${city.city.toLowerCase()}|${city.country.toLowerCase()}`

/** How well a city matches the typed query (0 = no match). */
function matchScore(city: CityOption, query: string): number {
  const q = query.trim().toLowerCase()
  if (!q) return 0
  const name = city.city.toLowerCase()
  const country = city.country.toLowerCase()
  if (name === q) return 100
  if (name.startsWith(q)) return 80
  if (name.split(/[^a-z]+/).some((word) => word.startsWith(q))) return 60
  if (name.includes(q)) return 40
  if (country.startsWith(q)) return 20
  if (country.includes(q)) return 10
  return 0
}

/** Instant prefix/word matches over the bundled fallback list. */
export function searchLocalCities(query: string, limit = 6): CityOption[] {
  return CITIES
    .map((city) => ({ city, score: matchScore(city, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.city.city.localeCompare(b.city.city))
    .slice(0, limit)
    .map((entry) => entry.city)
}

/** Worldwide results from the backend geocoder (cached per query). */
export async function searchRemoteCities(query: string, signal?: AbortSignal): Promise<CityOption[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const cacheKey = q.toLowerCase()
  const cached = remoteCache.get(cacheKey)
  if (cached) return cached

  try {
    const response = await fetch(`/api/cities?q=${encodeURIComponent(q)}`, { signal })
    if (!response.ok) return []
    const data = (await response.json()) as { ok?: boolean; cities?: unknown[] }
    if (data.ok !== true || !Array.isArray(data.cities)) return []

    const cities: CityOption[] = data.cities
      .map((raw) => raw as Record<string, unknown>)
      .filter((raw) =>
        typeof raw.city === 'string' &&
        Number.isFinite(Number(raw.lat)) && Number.isFinite(Number(raw.lon)))
      .map((raw) => ({
        id: String(raw.id),
        city: String(raw.city),
        country: typeof raw.country === 'string' ? raw.country : '',
        admin1: typeof raw.admin1 === 'string' ? raw.admin1 : '',
        lat: Number(raw.lat),
        lon: Number(raw.lon),
        emoji: '📍',
        label: '',
        temp: null,
      }))

    remoteCache.set(cacheKey, cities)
    return cities
  } catch {
    return []
  }
}

/** Local hits first on ties, but exact/better name matches win overall. */
export function mergeCityResults(
  local: CityOption[],
  remote: CityOption[],
  limit = 8,
  query = '',
): CityOption[] {
  const seen = new Set<string>()
  const merged: Array<{ city: CityOption; score: number; order: number }> = []
  for (const city of [...local, ...remote]) {
    const key = keyOf(city)
    if (seen.has(key)) continue
    seen.add(key)
    merged.push({ city, score: matchScore(city, query), order: merged.length })
  }
  return merged
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((entry) => entry.city)
}
