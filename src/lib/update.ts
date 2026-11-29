// Aggiornamenti dell'app senza schermi vuoti.
//
// Quando pubblico una nuova versione, i file delle schermate cambiano nome e quelli
// vecchi spariscono dal server. Se l'app era già aperta, aprire una schermata non ancora
// caricata cercherebbe un file che non esiste più. Quindi:
// 1. appena la nuova versione è pronta, al primo cambio di pagina ricarichiamo l'app
// 2. se un file manca comunque, ricarichiamo una volta da soli

let updateReady = false

if ('serviceWorker' in navigator) {
  // c'era già una versione attiva: se ne arriva un'altra, è un aggiornamento
  const hadController = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) updateReady = true
  })
}

/** Da chiamare a ogni cambio di pagina: se c'è una nuova versione, la carica adesso */
export function applyUpdateIfReady() {
  if (!updateReady) return false
  updateReady = false
  window.location.reload()
  return true
}

const RELOAD_KEY = 'reloadedForUpdate'

/** Ricarica l'app una sola volta (evita di ricaricare all'infinito se il problema è un altro) */
export function reloadOnce(): boolean {
  const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
  if (Date.now() - last < 30_000) return false
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  window.location.reload()
  return true
}

/** È l'errore di un file dell'app che non si trova (tipicamente dopo un aggiornamento)? */
export function isChunkError(e: unknown) {
  const msg = String((e as Error)?.message ?? e)
  return /dynamically imported module|Importing a module script failed|error loading dynamically|Failed to fetch|ChunkLoadError|Loading chunk/i.test(msg)
}

// Vite avvisa quando non riesce a caricare un file di una schermata
window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnce()) e.preventDefault()
})
