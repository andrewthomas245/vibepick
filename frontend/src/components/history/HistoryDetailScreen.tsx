import { useEffect, useRef, useState } from 'react'
import type { HistoryRecord } from '../../history'
import { historyCityLabel, historyDateCompact, historyDateParts, historyIntentMeta, historyMoodMeta } from '../../history'
import TopPickCard from '../results/TopPickCard'
import AlsoCard from '../results/AlsoCard'

interface HistoryDetailScreenProps {
  record: HistoryRecord
  /** The currently promoted pick within this saved discovery. */
  topId: string
  isSaved: (id: string) => boolean
  onToggleFav: (id: string) => void
  onRotate: () => void
  onMakeTop: (id: string) => void
  onBack: () => void
  /** Start the featured song's preview automatically when it appears. */
  autoplay: boolean
  /** Back-button label; defaults to the History list. */
  backLabel?: string
}

export default function HistoryDetailScreen({
  record,
  topId,
  isSaved,
  onToggleFav,
  onRotate,
  onMakeTop,
  onBack,
  autoplay,
  backLabel = 'Back to History',
}: HistoryDetailScreenProps) {
  const when = historyDateParts(record.createdAt)
  const whenShort = historyDateCompact(record.createdAt)
  const mood = historyMoodMeta(record)
  const intent = historyIntentMeta(record)

  const top = record.picks.find((pick) => pick.id === topId) || record.picks[0]
  const others = record.picks.filter((pick) => pick.id !== top.id)
  // The saved discovery's rank-1 pick never changes when another card is
  // promoted, so the Top pick badge follows it through the layout.
  const rankOneId = record.picks[0]?.id

  // Rotate/make-top replay the same subtle pop as the results screen.
  // The screen-open frame is skipped (screenIn already covers it), and
  // keying the card by pick id restarts the animation cleanly.
  const [animate, setAnimate] = useState(false)
  const firstChange = useRef(true)
  useEffect(() => {
    if (firstChange.current) {
      firstChange.current = false
      return
    }
    setAnimate(true)
  }, [top.id])

  return (
    <section className="screen history-detail-screen" aria-label="A previous discovery">
      <div className="history-detail-top">
        <div className="history-detail-bar">
          <button type="button" className="btn ghost sm back-link" onClick={onBack}>
            <span aria-hidden="true">←</span> {backLabel}
          </button>
          <span className="history-detail-when">
            Discovered {whenShort}{when.time ? ` · ${when.time}` : ''}
          </span>
        </div>
        <div className="history-detail-meta">
          <p className="history-meta-line">
            <span className="history-meta-item">
              {mood.emoji} {mood.label}
              <span className="history-meta-dot" aria-hidden="true">·</span>
            </span>
            <span className="history-meta-item">
              {intent.emoji} {intent.label}
              {record.city && <span className="history-meta-dot" aria-hidden="true">·</span>}
            </span>
            {record.city && (
              <span className="history-meta-item">{historyCityLabel(record.city)}</span>
            )}
          </p>
          <span className="chip chip-verified history-detail-status">✓ {record.picks.length} verified</span>
        </div>
      </div>

      <div id="historyTopPickWrap">
        <TopPickCard
          key={top.id}
          item={top}
          saved={isSaved(top.id)}
          animate={animate}
          count={record.picks.length}
          history
          rankOne={top.id === rankOneId}
          autoplay={autoplay}
          onToggleFav={onToggleFav}
          onRotate={onRotate}
        />
      </div>

      <div className="also-head">
        <h2>Also in your shortlist</h2>
        <span>{others.length} more verified</span>
      </div>
      <div className="also-grid">
        {others.map((item) => (
          <AlsoCard
            key={item.id}
            item={item}
            saved={isSaved(item.id)}
            isTopPick={item.id === rankOneId}
            onMakeTop={onMakeTop}
            onToggleFav={onToggleFav}
          />
        ))}
      </div>

      <p className="fair-note results-fair-note">
        A saved discovery — rotating and reordering are free and never use a session.
      </p>
    </section>
  )
}
