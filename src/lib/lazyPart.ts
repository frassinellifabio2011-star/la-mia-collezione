// Pezzi dell'app scaricati solo quando servono: così all'apertura si carica il minimo.
// Se il file non si trova (succede dopo un aggiornamento) ricarichiamo l'app una volta invece di lasciare il vuoto.
import { lazy, type ComponentType } from 'react'
import { isChunkError, reloadOnce } from './update'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPart<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((e) => {
      if (isChunkError(e) && reloadOnce()) return new Promise<never>(() => {}) // la pagina si sta ricaricando
      throw e
    }),
  )
}

/** Scarica in anticipo quando il telefono non ha altro da fare, così poi si apre subito */
export function whenIdle(load: () => Promise<unknown>, wait = 1500) {
  setTimeout(() => {
    const go = () => void load().catch(() => undefined)
    if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 4000 })
    else go()
  }, wait)
}
