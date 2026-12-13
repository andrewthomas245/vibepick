/* =====================================================================
   VibePick — weather vocabulary

   One place that turns a WMO weather code (Open-Meteo) or a legacy
   label ("Rainy") into a small, deterministic profile: a display label,
   an emoji, a short prompt phrase, and the genre/shelf hints each
   discovery source understands.

   Weather is a *nudge*, never the judge: each source adds at most +1
   on top of its mood gate (primary genre ×3). A rainy evening can
   reorder plausible picks; it can never outvote the chosen mood.
   ===================================================================== */

export const WEATHER_KEYS = new Set([
  'clear', 'cloudy', 'rain', 'storm', 'snow', 'fog', 'hot', 'cold', 'mild',
])

/** Accepts a profile key, a legacy label ("Rainy"), or free text. */
export function normalizeWeather(value) {
  const raw = String(value || '').trim().toLowerCase()
  if (!raw) return ''
  if (WEATHER_KEYS.has(raw)) return raw
  const aliases = {
    sunny: 'clear', 'mostly clear': 'clear', crisp: 'cold',
    'partly cloudy': 'cloudy', overcast: 'cloudy', humid: 'hot', warm: 'hot',
    rainy: 'rain', drizzle: 'rain', showers: 'rain', 'light rain': 'rain',
    'heavy rain': 'rain', 'freezing rain': 'cold',
    stormy: 'storm', thunderstorm: 'storm', 'thunderstorm with hail': 'storm',
    snowy: 'snow', 'snow showers': 'snow',
    foggy: 'fog', mist: 'fog', haze: 'fog',
    breezy: 'mild', 'light breeze': 'mild',
  }
  return aliases[raw] || ''
}

const PROFILES = {
  clear: {
    label: 'Clear', emoji: '☀️', phrase: 'a clear evening',
    genres: ['Comedy', 'Adventure', 'Romance'],
    bookSubjects: ['humor', 'adventure', 'love stories'],
    podcastGenres: ['Comedy', 'Society & Culture'],
    musicGenres: ['pop', 'indie', 'rock', 'electronic'],
  },
  cloudy: {
    label: 'Cloudy', emoji: '☁️', phrase: 'a grey, cloudy evening',
    genres: ['Drama', 'Mystery', 'Comedy'],
    bookSubjects: ['fiction', 'mystery', 'cozy'],
    podcastGenres: ['Society & Culture', 'Fiction'],
    musicGenres: ['indie', 'alternative', 'ambient'],
  },
  rain: {
    label: 'Rainy', emoji: '🌧️', phrase: 'a rainy evening',
    genres: ['Mystery', 'Drama', 'Romance'],
    bookSubjects: ['mystery', 'cozy', 'love stories'],
    podcastGenres: ['Fiction', 'Comedy', 'Society & Culture'],
    musicGenres: ['jazz', 'ambient', 'acoustic', 'folk', 'indie'],
  },
  storm: {
    label: 'Stormy', emoji: '⛈️', phrase: 'a stormy night',
    genres: ['Thriller', 'Mystery', 'Horror'],
    bookSubjects: ['thrillers', 'mystery'],
    podcastGenres: ['True Crime', 'Fiction'],
    musicGenres: ['electronic', 'rock', 'ambient'],
  },
  snow: {
    label: 'Snowy', emoji: '❄️', phrase: 'a snowy evening',
    genres: ['Drama', 'Romance', 'Family'],
    bookSubjects: ['cozy', 'love stories'],
    podcastGenres: ['Fiction', 'Kids & Family'],
    musicGenres: ['classical', 'acoustic', 'folk'],
  },
  fog: {
    label: 'Foggy', emoji: '🌫️', phrase: 'a foggy evening',
    genres: ['Mystery', 'Thriller', 'Drama'],
    bookSubjects: ['mystery', 'thrillers'],
    podcastGenres: ['True Crime', 'Fiction'],
    musicGenres: ['ambient', 'jazz', 'electronic'],
  },
  hot: {
    label: 'Hot', emoji: '🌞', phrase: 'a hot night',
    genres: ['Comedy', 'Action', 'Adventure'],
    bookSubjects: ['humor', 'adventure'],
    podcastGenres: ['Comedy', 'Sports'],
    musicGenres: ['latin', 'pop', 'soul', 'reggae'],
  },
  cold: {
    label: 'Cold', emoji: '🥶', phrase: 'a cold night',
    genres: ['Drama', 'Romance', 'Mystery'],
    bookSubjects: ['love stories', 'mystery', 'fiction'],
    podcastGenres: ['Society & Culture', 'Fiction'],
    musicGenres: ['folk', 'classical', 'blues', 'acoustic'],
  },
  mild: {
    label: 'Mild', emoji: '🌤️', phrase: 'a mild evening',
    genres: [], bookSubjects: [], podcastGenres: [], musicGenres: [],
  },
}

/** Full profile for a normalized key; empty profile for unknown weather. */
export function weatherProfile(value) {
  const key = normalizeWeather(value)
  return { key, ...(PROFILES[key] || { label: '', emoji: '📍', phrase: '', genres: [], bookSubjects: [], podcastGenres: [], musicGenres: [] }) }
}

/** WMO weather code (Open-Meteo) -> display + profile key. */
export function describeWeatherCode(code, tempC) {
  const numeric = Number(code)
  const temp = Number(tempC)
  let key = 'cloudy'
  if (numeric === 0 || numeric === 1) key = 'clear'
  else if (numeric === 2 || numeric === 3) key = 'cloudy'
  else if (numeric === 45 || numeric === 48) key = 'fog'
  else if ((numeric >= 51 && numeric <= 57) || (numeric >= 61 && numeric <= 65) ||
    (numeric >= 80 && numeric <= 82)) key = 'rain'
  else if (numeric === 66 || numeric === 67) key = 'cold'
  else if ((numeric >= 71 && numeric <= 77) || numeric === 85 || numeric === 86) key = 'snow'
  else if (numeric >= 95) key = 'storm'

  // Temperature extremes speak louder than a clear/cloudy sky.
  if (Number.isFinite(temp)) {
    if (temp >= 30 && (key === 'clear' || key === 'cloudy')) key = 'hot'
    else if (temp <= 2 && (key === 'clear' || key === 'cloudy')) key = 'cold'
  }

  const profile = PROFILES[key]
  return { key, label: profile.label, emoji: profile.emoji }
}
