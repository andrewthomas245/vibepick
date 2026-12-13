/* =====================================================================
   VibePick — favorites (localStorage, prototype rules)
   ===================================================================== */

import type { CatalogItem } from './data/catalog-items'

const FAV_KEY = 'vibepick-proto-favorites-v2'

export type SavedItem = CatalogItem & {
  savedAt: number
  /** True when the item was rank 1 of its discovery, so it keeps the Top pick badge. */
  topPick?: boolean
  /** The discovery record it was saved from, for "see the other four". */
  historyId?: string
}

export function loadSaved(): SavedItem[] {
  try {
    const raw = localStorage.getItem(FAV_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
  } catch {
    return []
  }
}

export function persistSaved(saved: SavedItem[]): void {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(saved))
  } catch {
    /* in-memory only */
  }
}
