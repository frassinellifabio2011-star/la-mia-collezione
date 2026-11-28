// Notifiche in basso ("toast") con pulsante Annulla, usabili da tutta l'app.
import { useSyncExternalStore } from 'react'

export interface ToastData {
  id: number
  text: string
  undo?: () => void
  tone?: 'ok' | 'error'
}

let current: ToastData | null = null
let timer: number | undefined
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function showToast(text: string, opts: { undo?: () => void; tone?: 'ok' | 'error'; ms?: number } = {}) {
  current = { id: nextId++, text, undo: opts.undo, tone: opts.tone ?? 'ok' }
  clearTimeout(timer)
  timer = window.setTimeout(hideToast, opts.ms ?? (opts.undo ? 4000 : 2500))
  emit()
}

export function hideToast() {
  current = null
  emit()
}

export function useToast() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}

/** Piccola vibrazione sui telefoni Android quando aggiungi qualcosa */
export function haptic(ms = 12) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* non supportato */
  }
}
