// Sincronizzazione con Google Drive: scarica, unisce, applica, ricarica.
import Dexie from 'dexie'
import { useSyncExternalStore } from 'react'
import { db, getMeta, setMeta } from '../db'
import { loadSetCards } from '../lib/catalog'
import { AuthError, connect, DATA_FILE, download, getClientId, getToken, imageFileName, isImageFile, listFiles, remove, upload, wasConnected } from './drive'
import { mergeSnapshots, type Snapshot } from './merge'
import { applySnapshot, buildSnapshot } from './snapshot'
import { driveCopyDue, driveCopyName, DRIVE_KEEP, isDriveCopy } from '../lib/safety'

export type SyncState = 'off' | 'idle' | 'syncing' | 'needs-auth' | 'error'
export interface SyncStatus {
  state: SyncState
  lastSync?: number
  message?: string
  progress?: string
}

let status: SyncStatus = { state: 'off' }
const listeners = new Set<() => void>()
function set(s: Partial<SyncStatus>) {
  const was = status.state
  status = { ...status, ...s }
  listeners.forEach((l) => l())
  // a fine sincronizzazione: la modalità «solo collezione» segue l'altro dispositivo
  if (was === 'syncing' && status.state === 'idle') import('../lib/solo').then((m) => m.syncSolo()).catch(() => {})
  if (status.state === 'needs-auth') armReconnect()
}

// ---------- riconnessione automatica ----------
// Google concede l'accesso per circa un'ora. Per rinnovarlo serve un tuo tocco
// (i browser bloccano le finestre aperte senza un gesto): lo agganciamo al primo
// tocco che fai nell'app, così non devi cercare il pulsante "Ricollegati".
let armed = false
let lastAttempt = 0
function armReconnect() {
  if (armed || !wasConnected() || Date.now() - lastAttempt < 10 * 60_000) return
  armed = true
  const onTap = (e: Event) => {
    // il pulsante "Ricollegati" fa già da sé
    if ((e.target as HTMLElement).closest?.('[data-reconnect]')) return
    document.removeEventListener('pointerup', onTap, true)
    armed = false
    lastAttempt = Date.now()
    connect(true)
      .then(() => {
        set({ state: 'idle', message: undefined })
        return syncNow()
      })
      .catch(() => set({ state: 'needs-auth' }))
  }
  document.addEventListener('pointerup', onTap, true)
}
export function useSyncStatus() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}

let running: Promise<void> | null = null
let applying = false
// le scritture fatte dalla sincronizzazione stessa non devono farne partire un'altra
let quietUntil = 0

/** Una sincronizzazione completa. Se ne è già in corso una, aspetta quella. */
export function syncNow(): Promise<void> {
  running ??= doSync().finally(() => {
    running = null
    quietUntil = Date.now() + 2000
  })
  return running
}

async function doSync() {
  if (!getToken()) {
    set({ state: wasConnected() ? 'needs-auth' : 'off', progress: undefined })
    return
  }
  if (!navigator.onLine) return
  set({ state: 'syncing', message: undefined, progress: 'Controllo Google Drive…' })
  try {
    const files = await listFiles()
    const dataFile = files.find((f) => f.name === DATA_FILE)

    // 1. scarica la copia su Drive (se c'è)
    let remote: Snapshot | null = null
    if (dataFile) {
      const r = (await (await download(dataFile.id)).json()) as Snapshot
      if (r?.app === 'la-mia-collezione') remote = r
    }

    // 2. unisci con la collezione di questo dispositivo e applica
    set({ progress: 'Unisco le modifiche…' })
    const local = await buildSnapshot()
    const merged = mergeSnapshots(local, remote)
    applying = true
    try {
      await applySnapshot(local, merged)
    } finally {
      applying = false
    }

    // 3. foto: carica le nuove, scarica quelle che mancano, togli quelle cancellate
    const remoteImgs = new Map(files.filter((f) => isImageFile(f.name)).map((f) => [f.name, f.id]))
    const wanted = new Set(merged.images.map(imageFileName))
    let i = 0
    for (const key of merged.images) {
      const name = imageFileName(key)
      const local = await db.images.get(key)
      if (local && !remoteImgs.has(name)) {
        set({ progress: `Carico le foto… ${++i}` })
        await upload(name, local.blob)
      } else if (!local && remoteImgs.has(name)) {
        set({ progress: `Scarico le foto… ${++i}` })
        const blob = await (await download(remoteImgs.get(name)!)).blob()
        await db.images.put({ key, blob })
      }
    }
    // una foto su Drive si cancella solo se l'hai tolta tu (c'è la lapide): mai per un errore
    const goneImgs = new Set(Object.keys(merged.tombstones).map(imageFileName))
    for (const [name, id] of remoteImgs) {
      if (!wanted.has(name) && goneImgs.has(name)) await remove(id).catch(() => {})
    }

    // 4. salva su Drive la copia unita
    set({ progress: 'Salvo su Google Drive…' })
    const body = new Blob([JSON.stringify({ ...merged, at: Date.now(), device: local.device })], { type: 'application/json' })
    await upload(DATA_FILE, body, dataFile?.id)

    // copia di sicurezza settimanale (le ultime 8 restano su Drive)
    if ((merged.owned.length || merged.uniques.length || merged.movies?.length) && (await driveCopyDue())) {
      set({ progress: 'Salvo la copia della settimana…' })
      await upload(driveCopyName(), body)
      await setMeta('lastDriveCopy', Date.now())
      const copies = files.filter((f) => isDriveCopy(f.name)).sort((a, b) => b.name.localeCompare(a.name))
      for (const old of copies.slice(DRIVE_KEEP - 1)) await remove(old.id).catch(() => {})
    }

    const now = Date.now()
    await setMeta('lastSync', now)
    dirty = false
    set({ state: 'idle', lastSync: now, progress: undefined })

    // 5. a parte, senza bloccare: scarica le carte complete solo dei set che usi davvero
    //    (quelli arrivati dall'altro dispositivo), così l'album è completo
    const used = new Set([...merged.owned.filter((o) => o.total > 0).map((o) => o.setKey), ...merged.wishlist.map((w) => w.setKey)])
    void loadMissingSets([...used])
  } catch (e) {
    applying = false
    if (e instanceof AuthError) set({ state: 'needs-auth', progress: undefined, message: undefined })
    else set({ state: 'error', progress: undefined, message: (e as Error).message })
  }
}

// ---------- sincronizzazione automatica ----------
let dirty = false
let timer: number | undefined
let autoStarted = false

/** Da chiamare una volta all'avvio dell'app */
export async function startAutoSync() {
  const last = await getMeta<number>('lastSync')
  set({ lastSync: last, state: getToken() ? 'idle' : wasConnected() ? 'needs-auth' : 'off' })
  if (!getClientId() || !wasConnected() || autoStarted) return
  autoStarted = true

  // dopo ogni modifica, sincronizza entro 20 secondi
  const schedule = () => {
    if (applying || running || Date.now() < quietUntil) return
    dirty = true
    if (!getToken()) return set({ state: 'needs-auth' })
    clearTimeout(timer)
    timer = window.setTimeout(() => syncNow(), 20_000)
  }
  // Dexie avvisa di ogni scrittura nel database
  Dexie.on('storagemutated', schedule)

  // quando esci dall'app (o cambi scheda) e ci sono modifiche, sincronizza subito
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && dirty) syncNow()
    // al ritorno nell'app: controlla le novità dall'altro dispositivo (al massimo ogni minuto)
    if (document.visibilityState === 'visible' && Date.now() - (status.lastSync ?? 0) > 60_000) syncNow()
  })
  window.addEventListener('online', () => syncNow())

  // all'apertura
  setTimeout(() => syncNow(), 1500)
}

/** Le copie settimanali su Drive, dalla più recente */
export async function listDriveCopies() {
  if (!getToken()) return []
  return (await listFiles()).filter((f) => isDriveCopy(f.name)).sort((a, b) => b.name.localeCompare(a.name))
}
export async function readDriveCopy(id: string): Promise<Snapshot> {
  return (await (await download(id)).json()) as Snapshot
}

/** Scarica le carte dei set usati che su questo dispositivo non sono ancora stati aperti */
async function loadMissingSets(setKeys: string[]) {
  const sets = await db.sets.bulkGet(setKeys.filter((k) => !k.startsWith('custom:')))
  for (const s of sets) {
    if (s && !s.loadedAt) await loadSetCards(s.key).catch(() => {})
  }
}
