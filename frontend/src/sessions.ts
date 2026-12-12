/* =====================================================================
   VibePick — daily discovery sessions (localStorage, prototype rules)

   5 successful discoveries per local day. A failed/empty build consumes
   nothing. Rotate/make-top is free and never touches this counter.
   ===================================================================== */

const SESSION_KEY = 'vibepick-proto-sessions-v1'

export const DAILY_SESSION_LIMIT = 5

let sessionRecord: { day: string; used: number } | null = null

export function todayKey(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return now.getFullYear() + '-' + month + '-' + day
}

function readSessionRecord(): { day: string; used: number } | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== 'object') return null
    const used = Number(parsed.used)
    if (!Number.isFinite(used)) return null
    return {
      day: String(parsed.day || ''),
      used: Math.max(0, Math.min(DAILY_SESSION_LIMIT, Math.floor(used))),
    }
  } catch {
    return null
  }
}

function persistSessionRecord(record: { day: string; used: number }): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(record))
  } catch {
    /* fall back to the in-memory record */
  }
}

function getSessionRecord(): { day: string; used: number } {
  const key = todayKey()
  const stored = readSessionRecord()
  if (stored && stored.day === key) {
    sessionRecord = stored
    return stored
  }
  if (!sessionRecord || sessionRecord.day !== key) {
    sessionRecord = { day: key, used: 0 }
  }
  persistSessionRecord(sessionRecord)
  return sessionRecord
}

export function sessionsRemaining(): number {
  return Math.max(0, DAILY_SESSION_LIMIT - getSessionRecord().used)
}

/** Returns false when the daily allowance is already spent. */
export function consumeSession(): boolean {
  const record = getSessionRecord()
  if (record.used >= DAILY_SESSION_LIMIT) return false
  record.used += 1
  persistSessionRecord(record)
  return true
}

/** Dev-tools only: restores the full allowance for today. */
export function resetSessionsForTesting(): void {
  const record = getSessionRecord()
  record.used = 0
  persistSessionRecord(record)
}

export function msUntilReset(): number {
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0)
  return Math.max(0, next.getTime() - now.getTime())
}

export function formatResetClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':')
}

export function formatResetShort(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours >= 1) return rest > 0 ? `${hours}h ${rest}m` : `${hours}h`
  return `${minutes}m`
}

export function sessionSummary(): string {
  const remaining = sessionsRemaining()
  return remaining === 0
    ? `No sessions left today; you can still rotate your five. Resets in ${formatResetShort(msUntilReset())}.`
    : `${remaining} of ${DAILY_SESSION_LIMIT} sessions left today.`
}
