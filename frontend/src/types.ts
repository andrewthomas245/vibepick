/* =====================================================================
   VibePick — shared types
   ===================================================================== */

export type Screen =
  | 'landing'
  | 'form'
  | 'results'
  | 'favorites'
  | 'favoriteDetail'
  | 'history'
  | 'historyDetail'
  | 'limit'

export interface CityOption {
  id: string
  city: string
  country: string
  emoji: string
  label: string
  temp: number | null
  /** Coordinates from geocoding, used to fetch live weather. */
  lat?: number
  lon?: number
  /** Region/state from geocoding, shown to disambiguate same-name cities. */
  admin1?: string
  /** Normalized weather key ("rain") sent to the discovery engine. */
  weatherKey?: string
}

export type MusicFormat = 'album' | 'song' | 'any'

/** The answers that produce one discovery. Kept at app level so
 *  "Adjust the vibe" can return to the review with everything intact. */
export interface QuizAnswers {
  city: CityOption | null
  /** Preset mood id, or 'custom'. */
  mood: string | null
  customMood: string
  /** Activity intent id: movie | tv | book | music | podcast | surprise. */
  intent: string | null
  /** Required when intent is 'music'. */
  musicFormat: MusicFormat | null
}
