import { createContext, useContext } from 'react'

export interface ToastAction {
  label?: string
  onClick: () => void
}

export interface UIApi {
  /** Show a short toast, optionally with one action button (e.g. Undo). */
  toast: (message: string, action?: ToastAction) => void
  /** Send a message to the screen-reader live region. */
  announce: (message: string) => void
}

export const UIContext = createContext<UIApi | null>(null)

export function useUI(): UIApi {
  const ctx = useContext(UIContext)
  if (!ctx) throw new Error('useUI requires a UIContext provider')
  return ctx
}
