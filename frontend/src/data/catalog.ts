/* =====================================================================
   VibePick — quiz and catalogue reference data (mock, prototype)
   ===================================================================== */

import type { CityOption } from '../types'
import type { Medium } from './catalog-items'

export interface MediaInfo {
  label: string
  plural: string
  icon: string
  source: string
}

export const MEDIA: Record<Medium, MediaInfo> = {
  movie: { label: 'Movie', plural: 'Movies', icon: '🎬', source: 'TMDB' },
  tv: { label: 'TV show', plural: 'TV shows', icon: '📺', source: 'TMDB' },
  book: { label: 'Book', plural: 'Books', icon: '📖', source: 'Open Library' },
  album: { label: 'Album', plural: 'Albums', icon: '💿', source: 'Apple Music' },
  song: { label: 'Song', plural: 'Songs', icon: '🎵', source: 'Apple Music' },
  podcast: { label: 'Podcast', plural: 'Podcasts', icon: '🎙️', source: 'Apple Podcasts' },
}

/** Lookup for catalog items, whose `medium` field is inferred as string. */
export function mediaFor(medium: string): MediaInfo {
  return MEDIA[medium as Medium]
}

/** Albums, songs and podcasts ship square artwork; movies/TV/books are 2:3. */
export function isSquareArtwork(medium: string): boolean {
  return medium === 'album' || medium === 'song' || medium === 'podcast'
}

export interface MoodPreset {
  id: string
  icon: string
  label: string
  sub: string
}

export interface IntentOption {
  id: string
  icon: string
  label: string
  short: string
  sub: string
}

export const MOODS: MoodPreset[] = [
  { id: 'tired', icon: '😴', label: 'Tired', sub: 'Keep it easy' },
  { id: 'happy', icon: '😄', label: 'Happy', sub: 'More of the good stuff' },
  { id: 'down', icon: '🌧️', label: 'A little down', sub: 'Lift me up' },
  { id: 'curious', icon: '🧭', label: 'Curious', sub: 'Show me something different' },
  { id: 'energetic', icon: '⚡', label: 'Energetic', sub: 'Bring the pace' },
  { id: 'romantic', icon: '🕯️', label: 'Romantic', sub: 'Set the mood' },
]

export const INTENTS: IntentOption[] = [
  { id: 'movie', icon: '🎬', label: 'Watch a movie', short: 'A movie', sub: 'One sitting, one story' },
  { id: 'tv', icon: '📺', label: 'Watch a TV show', short: 'A TV show', sub: 'A world to sink into' },
  { id: 'book', icon: '📖', label: 'Read a book', short: 'A book', sub: 'A few pages before bed' },
  { id: 'music', icon: '🎵', label: 'Listen to music', short: 'Music', sub: 'Albums or individual songs' },
  { id: 'podcast', icon: '🎙️', label: 'Listen to a podcast', short: 'Podcast', sub: 'A story for your ears' },
  { id: 'surprise', icon: '🎲', label: 'Surprise me', short: 'Surprise me', sub: 'Mix movies, TV, books, music and podcasts' },
]

export const CITIES: CityOption[] = [
  { id: 'hcm', city: 'Ho Chi Minh City', country: 'Vietnam', emoji: '🌧️', label: 'Rainy', temp: 24 },
  { id: 'hanoi', city: 'Hanoi', country: 'Vietnam', emoji: '🌦️', label: 'Drizzle', temp: 19 },
  { id: 'danang', city: 'Da Nang', country: 'Vietnam', emoji: '☀️', label: 'Clear', temp: 26 },
  { id: 'tokyo', city: 'Tokyo', country: 'Japan', emoji: '☁️', label: 'Cloudy', temp: 12 },
  { id: 'london', city: 'London', country: 'United Kingdom', emoji: '🌧️', label: 'Rainy', temp: 9 },
  { id: 'nyc', city: 'New York', country: 'United States', emoji: '🌤️', label: 'Crisp', temp: 7 },
  { id: 'singapore', city: 'Singapore', country: 'Singapore', emoji: '🌴', label: 'Humid', temp: 30 },
  { id: 'bangkok', city: 'Bangkok', country: 'Thailand', emoji: '🌞', label: 'Warm', temp: 31 },
]

/** Quick-city chips shown under the search field. */
export const QUICK_CITY_IDS = ['hcm', 'london', 'tokyo', 'nyc']

export function findCity(id: string): CityOption | undefined {
  return CITIES.find((city) => city.id === id)
}
