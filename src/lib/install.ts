// Installazione dell'app (Chrome su Android e su PC) e stato della connessione.
import { useSyncExternalStore } from 'react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault() // lo mostriamo noi col pulsante "Installa"
  deferred = e as InstallPromptEvent
  emit()
})
window.addEventListener('appinstalled', () => {
  deferred = null
  emit()
})
window.addEventListener('online', emit)
window.addEventListener('offline', emit)

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/** true se il browser permette di installare l'app adesso */
export function useCanInstall() {
  return useSyncExternalStore(subscribe, () => !!deferred)
}

export async function promptInstall() {
  if (!deferred) return false
  await deferred.prompt()
  const { outcome } = await deferred.userChoice
  deferred = null
  emit()
  return outcome === 'accepted'
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine)
}
