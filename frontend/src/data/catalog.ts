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

/**
 * Bundled fallback cities. The live search also asks the backend's
 * Open-Meteo geocoder, so any city in the world can be found; this list
 * keeps the field instant and usable if that request fails. Weather for
 * every city — bundled or remote — is fetched live.
 */
type CitySeed = [id: string, city: string, country: string, lat: number, lon: number]

const CITY_SEEDS: CitySeed[] = [
  ['hcm', 'Ho Chi Minh City', 'Vietnam', 10.8231, 106.6297],
  ['hanoi', 'Hanoi', 'Vietnam', 21.0278, 105.8342],
  ['danang', 'Da Nang', 'Vietnam', 16.0544, 108.2022],
  ['tokyo', 'Tokyo', 'Japan', 35.6762, 139.6503],
  ['london', 'London', 'United Kingdom', 51.5072, -0.1276],
  ['nyc', 'New York', 'United States', 40.7128, -74.006],
  ['singapore', 'Singapore', 'Singapore', 1.3521, 103.8198],
  ['bangkok', 'Bangkok', 'Thailand', 13.7563, 100.5018],
  ['paris', 'Paris', 'France', 48.8566, 2.3522],
  ['berlin', 'Berlin', 'Germany', 52.52, 13.405],
  ['madrid', 'Madrid', 'Spain', 40.4168, -3.7038],
  ['barcelona', 'Barcelona', 'Spain', 41.3874, 2.1686],
  ['rome', 'Rome', 'Italy', 41.9028, 12.4964],
  ['milan', 'Milan', 'Italy', 45.4642, 9.19],
  ['amsterdam', 'Amsterdam', 'Netherlands', 52.3676, 4.9041],
  ['brussels', 'Brussels', 'Belgium', 50.8503, 4.3517],
  ['lisbon', 'Lisbon', 'Portugal', 38.7223, -9.1393],
  ['dublin', 'Dublin', 'Ireland', 53.3498, -6.2603],
  ['edinburgh', 'Edinburgh', 'United Kingdom', 55.9533, -3.1883],
  ['manchester', 'Manchester', 'United Kingdom', 53.4808, -2.2426],
  ['stockholm', 'Stockholm', 'Sweden', 59.3293, 18.0686],
  ['oslo', 'Oslo', 'Norway', 59.9139, 10.7522],
  ['copenhagen', 'Copenhagen', 'Denmark', 55.6761, 12.5683],
  ['helsinki', 'Helsinki', 'Finland', 60.1699, 24.9384],
  ['vienna', 'Vienna', 'Austria', 48.2082, 16.3738],
  ['zurich', 'Zurich', 'Switzerland', 47.3769, 8.5417],
  ['prague', 'Prague', 'Czechia', 50.0755, 14.4378],
  ['warsaw', 'Warsaw', 'Poland', 52.2297, 21.0122],
  ['budapest', 'Budapest', 'Hungary', 47.4979, 19.0402],
  ['athens', 'Athens', 'Greece', 37.9838, 23.7275],
  ['istanbul', 'Istanbul', 'Türkiye', 41.0082, 28.9784],
  ['moscow', 'Moscow', 'Russia', 55.7558, 37.6173],
  ['kyiv', 'Kyiv', 'Ukraine', 50.4501, 30.5234],
  ['dubai', 'Dubai', 'United Arab Emirates', 25.2048, 55.2708],
  ['doha', 'Doha', 'Qatar', 25.2854, 51.531],
  ['telaviv', 'Tel Aviv', 'Israel', 32.0853, 34.7818],
  ['mumbai', 'Mumbai', 'India', 19.076, 72.8777],
  ['delhi', 'Delhi', 'India', 28.6139, 77.209],
  ['bangalore', 'Bangalore', 'India', 12.9716, 77.5946],
  ['kolkata', 'Kolkata', 'India', 22.5726, 88.3639],
  ['chennai', 'Chennai', 'India', 13.0827, 80.2707],
  ['karachi', 'Karachi', 'Pakistan', 24.8607, 67.0011],
  ['dhaka', 'Dhaka', 'Bangladesh', 23.8103, 90.4125],
  ['colombo', 'Colombo', 'Sri Lanka', 6.9271, 79.8612],
  ['kathmandu', 'Kathmandu', 'Nepal', 27.7172, 85.324],
  ['kualalumpur', 'Kuala Lumpur', 'Malaysia', 3.139, 101.6869],
  ['jakarta', 'Jakarta', 'Indonesia', -6.2088, 106.8456],
  ['manila', 'Manila', 'Philippines', 14.5995, 120.9842],
  ['seoul', 'Seoul', 'South Korea', 37.5665, 126.978],
  ['beijing', 'Beijing', 'China', 39.9042, 116.4074],
  ['shanghai', 'Shanghai', 'China', 31.2304, 121.4737],
  ['hongkong', 'Hong Kong', 'Hong Kong', 22.3193, 114.1694],
  ['taipei', 'Taipei', 'Taiwan', 25.033, 121.5654],
  ['sydney', 'Sydney', 'Australia', -33.8688, 151.2093],
  ['melbourne', 'Melbourne', 'Australia', -37.8136, 144.9631],
  ['perth', 'Perth', 'Australia', -31.9523, 115.8613],
  ['auckland', 'Auckland', 'New Zealand', -36.8509, 174.7645],
  ['toronto', 'Toronto', 'Canada', 43.6532, -79.3832],
  ['vancouver', 'Vancouver', 'Canada', 49.2827, -123.1207],
  ['montreal', 'Montreal', 'Canada', 45.5019, -73.5674],
  ['chicago', 'Chicago', 'United States', 41.8781, -87.6298],
  ['losangeles', 'Los Angeles', 'United States', 34.0522, -118.2437],
  ['sanfrancisco', 'San Francisco', 'United States', 37.7749, -122.4194],
  ['seattle', 'Seattle', 'United States', 47.6062, -122.3321],
  ['boston', 'Boston', 'United States', 42.3601, -71.0589],
  ['washington', 'Washington, D.C.', 'United States', 38.9072, -77.0369],
  ['miami', 'Miami', 'United States', 25.7617, -80.1918],
  ['austin', 'Austin', 'United States', 30.2672, -97.7431],
  ['denver', 'Denver', 'United States', 39.7392, -104.9903],
  ['mexicocity', 'Mexico City', 'Mexico', 19.4326, -99.1332],
  ['bogota', 'Bogotá', 'Colombia', 4.711, -74.0721],
  ['lima', 'Lima', 'Peru', -12.0464, -77.0428],
  ['santiago', 'Santiago', 'Chile', -33.4489, -70.6693],
  ['buenosaires', 'Buenos Aires', 'Argentina', -34.6037, -58.3816],
  ['saopaulo', 'São Paulo', 'Brazil', -23.5505, -46.6333],
  ['rio', 'Rio de Janeiro', 'Brazil', -22.9068, -43.1729],
  ['cairo', 'Cairo', 'Egypt', 30.0444, 31.2357],
  ['lagos', 'Lagos', 'Nigeria', 6.5244, 3.3792],
  ['nairobi', 'Nairobi', 'Kenya', -1.2921, 36.8219],
  ['capetown', 'Cape Town', 'South Africa', -33.9249, 18.4241],
  ['johannesburg', 'Johannesburg', 'South Africa', -26.2041, 28.0473],
  ['casablanca', 'Casablanca', 'Morocco', 33.5731, -7.5898],
  ['riyadh', 'Riyadh', 'Saudi Arabia', 24.7136, 46.6753],
]

export const CITIES: CityOption[] = CITY_SEEDS.map(([id, city, country, lat, lon]) => ({
  id,
  city,
  country,
  lat,
  lon,
  emoji: '📍',
  label: '',
  temp: null,
}))

/** Quick-city chips shown under the search field. */
export const QUICK_CITY_IDS = ['hcm', 'london', 'tokyo', 'nyc']

export function findCity(id: string): CityOption | undefined {
  return CITIES.find((city) => city.id === id)
}
