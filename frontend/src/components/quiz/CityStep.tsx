import { useEffect, useRef, useState } from 'react'
import type { CityOption } from '../../types'
import { CITIES, QUICK_CITY_IDS, findCity } from '../../data/catalog'
import { reduceMotion } from '../../quizLogic'
import { useUI } from '../../ui-context'
import { cn } from '../../utils'

interface CityStepProps {
  city: CityOption | null
  onPickCity: (city: CityOption) => void
  onClearCity: () => void
  onNext: () => void
}

export default function CityStep({ city, onPickCity, onClearCity, onNext }: CityStepProps) {
  const { toast, announce } = useUI()
  // The prototype keeps the picked city's name in the input; this step
  // remounts on every visit, so seed the text from the current answer.
  const [query, setQuery] = useState(city?.city ?? '')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [locating, setLocating] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const geoTimerRef = useRef<number | null>(null)

  const queryLower = query.trim().toLowerCase()
  const matches = CITIES.filter((candidate) => {
    if (!queryLower) return true
    return `${candidate.city} ${candidate.country}`.toLowerCase().includes(queryLower)
  }).slice(0, 6)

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

  const pick = (picked: CityOption | undefined) => {
    if (!picked) return
    onPickCity(picked)
    setQuery(picked.city)
    closeSuggestions()
    inputRef.current?.blur()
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

  const useMyLocation = () => {
    if (locating) return
    setLocating(true)
    geoTimerRef.current = window.setTimeout(() => {
      geoTimerRef.current = null
      setLocating(false)
      pick(CITIES[0])
      toast('Demo location: Ho Chi Minh City')
      announce('Location set to Ho Chi Minh City.')
    }, reduceMotion() ? 120 : 900)
  }

  // Close the suggestion list when clicking outside the search field,
  // like the prototype's global handler.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) closeSuggestions()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // Never leave a pending demo-geolocation timer behind.
  useEffect(() => () => {
    if (geoTimerRef.current !== null) window.clearTimeout(geoTimerRef.current)
  }, [])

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
            placeholder="Search a city (optional)…"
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
          {matches.length === 0 ? (
            <div className="suggestion-empty">No match. Location is optional — you can skip it.</div>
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
                  <span className="suggestion-country">{candidate.country}</span>
                </span>
                <span className="suggestion-weather" aria-hidden="true">
                  {candidate.emoji} {candidate.temp}°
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
        <button type="button" className="geo-btn" disabled={locating} onClick={useMyLocation}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="6.5" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
          </svg>
          {locating ? (
            <>
              <span className="spinner" aria-hidden="true" /> Locating…
            </>
          ) : (
            <>
              Use my location
              <span className="mini-note">demo</span>
            </>
          )}
        </button>
        <span className="optional-note">No precise location needed.</span>
      </div>

      <div className="weather-slot" aria-live="polite">
        {city && (
          <div className="weather-card">
            <span className="weather-emoji" aria-hidden="true">{city.emoji}</span>
            <div className="weather-copy">
              <strong>{city.temp}° · {city.label}</strong>
              <span>{city.city}, {city.country}</span>
            </div>
            <button
              type="button"
              className="mini-chip"
              onClick={() => {
                onClearCity()
                setQuery('')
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
