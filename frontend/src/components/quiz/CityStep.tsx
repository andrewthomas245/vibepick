import { useEffect, useRef, useState } from 'react'
import type { CityOption } from '../../types'
import { QUICK_CITY_IDS, findCity } from '../../data/catalog'
import { mergeCityResults, searchLocalCities, searchRemoteCities } from '../../citySearch'
import { cn } from '../../utils'

interface CityStepProps {
  city: CityOption | null
  onPickCity: (city: CityOption) => void
  onClearCity: () => void
  onNext: () => void
}

interface WeatherInfo {
  temp: number
  label: string
  emoji: string
  key: string
}

/** Live conditions, cached per rounded coordinate for the session. */
const weatherCache = new Map<string, WeatherInfo>()

export default function CityStep({ city, onPickCity, onClearCity, onNext }: CityStepProps) {
  // The picked city's name stays in the input; this step remounts on every
  // visit, so seed the text from the current answer.
  const [query, setQuery] = useState(city?.city ?? '')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [remoteResult, setRemoteResult] = useState<{ query: string; cities: CityOption[] }>({ query: '', cities: [] })
  const [weatherState, setWeatherState] = useState<'idle' | 'loading' | 'ok' | 'error'>(
    city ? (city.temp != null ? 'ok' : city.lat != null ? 'loading' : 'error') : 'idle',
  )
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const selectedRef = useRef<string>(city?.id ?? '')
  const weatherAbortRef = useRef<AbortController | null>(null)

  const localMatches = searchLocalCities(query, 6)
  const normalizedQuery = query.trim().toLowerCase()
  const remote = remoteResult.query === normalizedQuery ? remoteResult.cities : []
  const matches = query.trim() ? mergeCityResults(localMatches, remote, 8, query) : []
  const searching = open && normalizedQuery.length >= 2 && remoteResult.query !== normalizedQuery

  // Keep the highlighted index inside the current match list (clamped at
  // render time — no effect needed). -1 means "nothing highlighted yet".
  const activeIdx = matches.length === 0 ? -1 : Math.min(activeIndex, matches.length - 1)

  const openSuggestions = () => {
    setOpen(true)
    setActiveIndex(-1)
  }

  const closeSuggestions = () => {
    setOpen(false)
    setActiveIndex(-1)
  }

  const moveSuggestion = (delta: number) => {
    if (!matches.length) return
    setActiveIndex((index) => {
      if (index < 0) return delta > 0 ? 0 : matches.length - 1
      return (index + delta + matches.length) % matches.length
    })
  }

  /** Fetch live weather for a city and feed it back through onPickCity. */
  const applyWeather = async (base: CityOption) => {
    if (base.lat == null || base.lon == null) {
      setWeatherState('error')
      return
    }
    const cacheKey = `${base.lat.toFixed(3)},${base.lon.toFixed(3)}`
    const cached = weatherCache.get(cacheKey)
    if (cached) {
      weatherAbortRef.current?.abort()
      if (selectedRef.current !== base.id) return
      onPickCity({ ...base, ...cached, weatherKey: cached.key })
      setWeatherState('ok')
      return
    }
    setWeatherState('loading')
    weatherAbortRef.current?.abort()
    const controller = new AbortController()
    weatherAbortRef.current = controller
    try {
      const response = await fetch(`/api/weather?lat=${base.lat}&lon=${base.lon}`, { signal: controller.signal })
      const data = (await response.json()) as Partial<WeatherInfo> & { ok?: boolean }
      if (!response.ok || data.ok !== true ||
          typeof data.temp !== 'number' || typeof data.label !== 'string') {
        throw new Error('weather unavailable')
      }
      const info: WeatherInfo = {
        temp: Math.round(data.temp),
        label: data.label,
        emoji: typeof data.emoji === 'string' && data.emoji ? data.emoji : '📍',
        key: typeof data.key === 'string' ? data.key : '',
      }
      weatherCache.set(cacheKey, info)
      if (controller.signal.aborted || selectedRef.current !== base.id) return
      onPickCity({ ...base, ...info, weatherKey: info.key })
      setWeatherState('ok')
    } catch {
      if (controller.signal.aborted || selectedRef.current !== base.id) return
      setWeatherState('error')
    }
  }

  const pick = (picked: CityOption | undefined) => {
    if (!picked) return
    selectedRef.current = picked.id
    onPickCity(picked)
    setQuery(picked.city)
    closeSuggestions()
    inputRef.current?.blur()
    setWeatherState(picked.temp != null ? 'ok' : 'loading')
    void applyWeather(picked)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) openSuggestions()
      moveSuggestion(1)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) openSuggestions()
      moveSuggestion(-1)
      return
    }
    if (event.key === 'Enter') {
      if (open && matches.length) {
        event.preventDefault()
        const index = activeIdx < 0 ? 0 : activeIdx
        pick(matches[index])
      }
      return
    }
    if (event.key === 'Escape') closeSuggestions()
  }

  // Debounced worldwide search behind the bundled instant matches.
  useEffect(() => {
    const q = query.trim()
    if (!open || q.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void searchRemoteCities(q, controller.signal).then((results) => {
        if (controller.signal.aborted) return
        setRemoteResult({ query: q.toLowerCase(), cities: results })
      })
    }, 220)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query, open])

  // Re-checking the weather when returning to this step with a city that
  // was picked before live weather resolved (or that has no coords yet).
  useEffect(() => {
    if (!city || city.temp != null || city.lat == null || city.lon == null) return
    selectedRef.current = city.id
    const timer = window.setTimeout(() => { void applyWeather(city) }, 0)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city?.id])

  // Close the suggestion list when clicking outside the search field.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) closeSuggestions()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // Leaving the step cancels an in-flight weather check, so a late
  // response can never overwrite a different city picked afterwards.
  useEffect(() => () => weatherAbortRef.current?.abort(), [])

  const showEmpty = open && query.trim().length > 0 && matches.length === 0 && !searching
  const showHint = open && query.trim().length === 0

  return (
    <section className="quiz-step" aria-labelledby="locationTitle">
      <span className="eyebrow">First, the setting</span>
      <h1 className="quiz-title" id="locationTitle" data-screen-title tabIndex={-1}>
        Where are you tonight?
      </h1>
      <p className="quiz-sub">
        Optional. Add a city for weather-aware picks, or keep it neutral — the mood matters more.
      </p>

      <div className="search-wrap" ref={wrapRef}>
        <div className="search-field">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.6-3.6" />
          </svg>
          <input
            ref={inputRef}
            id="cityInput"
            type="text"
            autoComplete="off"
            placeholder="Search any city (optional)…"
            aria-label="Search for your city"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls="suggestions"
            aria-activedescendant={open && activeIdx >= 0 ? `cityOpt-${activeIdx}` : undefined}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              openSuggestions()
            }}
            onFocus={openSuggestions}
            onKeyDown={handleKeyDown}
          />
        </div>
        <div className="suggestions" id="suggestions" role="listbox" aria-label="City suggestions" hidden={!open}>
          {showHint ? (
            <div className="suggestion-empty">Start typing a city — or try one below.</div>
          ) : showEmpty ? (
            <div className="suggestion-empty">No match. Location is optional — you can skip it.</div>
          ) : matches.length === 0 && searching ? (
            <div className="suggestion-empty">Searching cities…</div>
          ) : (
            matches.map((candidate, index) => (
              <button
                key={candidate.id}
                type="button"
                className={cn('suggestion', index === activeIdx && 'is-active')}
                role="option"
                aria-selected={index === activeIdx}
                id={`cityOpt-${index}`}
                onClick={() => pick(candidate)}
              >
                <span className="suggestion-main">
                  <strong>{candidate.city}</strong>
                  <span className="suggestion-country">
                    {candidate.admin1 ? `${candidate.admin1} · ` : ''}{candidate.country}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="quick-row">
        <span className="quick-label">Try</span>
        {QUICK_CITY_IDS.map((id) => (
          <button key={id} type="button" className="mini-chip" onClick={() => pick(findCity(id))}>
            {findCity(id)!.city}
          </button>
        ))}
      </div>

      <div className="location-actions">
        <span className="optional-note">No precise location needed.</span>
      </div>

      <div className="weather-slot" aria-live="polite">
        {city && (
          <div className="weather-card">
            <span className="weather-emoji" aria-hidden="true">
              {weatherState === 'loading' ? '⏳' : weatherState === 'ok' ? city.emoji : '📍'}
            </span>
            <div className="weather-copy">
              {weatherState === 'loading' ? (
                <strong>Checking the weather…</strong>
              ) : weatherState === 'ok' && city.temp != null ? (
                <strong>{city.temp}° · {city.label}</strong>
              ) : (
                <strong>Weather unavailable</strong>
              )}
              <span>{city.city}, {city.country}</span>
            </div>
            <button
              type="button"
              className="mini-chip"
              onClick={() => {
                onClearCity()
                setQuery('')
                setWeatherState('idle')
                selectedRef.current = ''
                closeSuggestions()
              }}
            >
              Clear
            </button>
          </div>
        )}
      </div>

      <div className="quiz-actions">
        <button type="button" className="btn primary" onClick={onNext}>
          Continue <span className="arrow" aria-hidden="true">→</span>
        </button>
        <span className="quiz-fineprint">Skip it if you'd rather stay anywhere.</span>
      </div>
    </section>
  )
}
