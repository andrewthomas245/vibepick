import { useEffect, useRef, useState } from 'react'
import type { HistoryRecord } from '../../history'
import { historyCityLabel, historyDateParts, historyDayKey, historyIntentMeta, historyMoodMeta } from '../../history'
import { isSquareArtwork, mediaFor } from '../../data/catalog'
import CoverArt from '../CoverArt'
import { cn } from '../../utils'

interface HistoryScreenProps {
  history: HistoryRecord[]
  onBack: () => void
  onOpen: (id: string, pickId?: string) => void
  onDelete: (id: string) => void
  onClearAll: () => void
  onStart: () => void
}

export default function HistoryScreen({ history, onBack, onOpen, onDelete, onClearAll, onStart }: HistoryScreenProps) {
  // Two-step "Clear all" confirm, resets 3.2s after the first click
  // (unmount also resets it, like the prototype's screen switch).
  const [confirmClear, setConfirmClear] = useState(false)
  const confirmTimerRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current)
  }, [])

  const handleClear = () => {
    if (!history.length) return
    if (!confirmClear) {
      setConfirmClear(true)
      confirmTimerRef.current = window.setTimeout(() => {
        confirmTimerRef.current = null
        setConfirmClear(false)
      }, 3200)
      return
    }
    if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current)
    setConfirmClear(false)
    onClearAll()
  }

  const groups: Array<{ key: string; records: HistoryRecord[] }> = []
  const byKey = new Map<string, { key: string; records: HistoryRecord[] }>()
  history.forEach((record) => {
    const key = historyDayKey(record.createdAt)
    let group = byKey.get(key)
    if (!group) {
      group = { key, records: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.records.push(record)
  })

  return (
    <section className="screen history-screen" aria-label="Your discovery history">
      <div className="screen-head">
        <button type="button" className="btn ghost sm back-link" onClick={onBack}>
          <span aria-hidden="true">←</span> Back
        </button>
        <span className="eyebrow">Your discovery trail</span>
        <h1 data-screen-title tabIndex={-1}>History</h1>
        <p>Every shortlist you've discovered, with the vibe that led to it.</p>
      </div>

      <div className="fav-toolbar history-toolbar">
        <span className="history-total">
          {history.length} {history.length === 1 ? 'discovery' : 'discoveries'}
        </span>
        {history.length > 0 && (
          <button
            type="button"
            className={cn('btn', 'ghost', 'sm', confirmClear && 'is-danger')}
            onClick={handleClear}
          >
            {confirmClear ? 'Click again to clear' : 'Clear all'}
          </button>
        )}
      </div>

      <div className="history-body">
        {history.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">🕘</span>
            <h2>Your story starts here.</h2>
            <p>Every discovery you make will appear here. Come back whenever you want to revisit your recommendations.</p>
            <button type="button" className="btn primary" onClick={onStart}>
              Find your first picks <span className="arrow" aria-hidden="true">→</span>
            </button>
          </div>
        ) : (
          groups.map((group) => {
            const when = historyDateParts(group.records[0].createdAt)
            return (
              <section className="history-day" aria-labelledby={`history-day-${group.key}`} key={group.key}>
                <h2 className="history-day-title" id={`history-day-${group.key}`}>
                  <time dateTime={group.key}>{when.date}</time>
                </h2>
                <div className="history-day-sets">
                  {group.records.map((record) => {
                    const when = historyDateParts(record.createdAt)
                    const mood = historyMoodMeta(record)
                    const intent = historyIntentMeta(record)
                    const topId = record.topId || record.picks[0].id
                    return (
                      <article className="history-card" key={record.id} onClick={() => onOpen(record.id)}>
                        <div className="history-card-head">
                          <span className="history-time">{when.time}</span>
                        </div>
                        <div className="history-prefs">
                          <span className="chip">{mood.emoji} {mood.label}</span>
                          <span className="chip">{intent.emoji} {intent.label}</span>
                          {record.city && (
                            <span className="chip">{historyCityLabel(record.city)}</span>
                          )}
                        </div>
                        <div className="history-picks" role="group" aria-label="Recommendations from this discovery">
                          {record.picks.map((pick) => {
                            const isTop = pick.id === topId
                            const media = mediaFor(pick.medium)
                            return (
                              <button
                                type="button"
                                className="history-mini"
                                key={pick.id}
                                aria-label={`Open discovery from ${when.time} with ${pick.title}${isTop ? ' as the top pick' : ' featured'}`}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  onOpen(record.id, pick.id)
                                }}
                              >
                                <span
                                  className={cn('history-mini-poster', isSquareArtwork(pick.medium) && 'is-square')}
                                  style={{ ['--p1' as string]: pick.p1, ['--p2' as string]: pick.p2 }}
                                  aria-hidden="true"
                                >
                                  {isTop && <span className="history-mini-top">Top pick</span>}
                                  {pick.emoji}
                                  <CoverArt item={pick} />
                                </span>
                                <span className="history-mini-title">{pick.title}</span>
                                <span className="history-mini-meta">{media.label} · {pick.year}</span>
                              </button>
                            )
                          })}
                        </div>
                        <div className="history-card-foot">
                          <button
                            type="button"
                            className="btn ghost sm history-open-btn"
                            aria-label={`Open discovery from ${when.time}`}
                            onClick={(event) => {
                              event.stopPropagation()
                              onOpen(record.id)
                            }}
                          >
                            Open discovery <span className="arrow" aria-hidden="true">→</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          className="icon-btn history-delete"
                          aria-label={`Delete discovery from ${when.date} at ${when.time}`}
                          title="Delete this discovery"
                          onClick={(event) => {
                            event.stopPropagation()
                            onDelete(record.id)
                          }}
                        >
                          <span aria-hidden="true">✕</span>
                        </button>
                      </article>
                    )
                  })}
                </div>
              </section>
            )
          })
        )}
      </div>
    </section>
  )
}
