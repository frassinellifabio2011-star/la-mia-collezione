// Avvisi sul telefono e storico dei prezzi dal tuo Firebase.
// L'app manda al tuo Firebase l'elenco delle carte da tenere d'occhio (quelle che hai e i desideri
// con il tuo prezzo). Ogni mattina GitHub scarica i prezzi, li salva nello storico e, se serve,
// ti manda una notifica. Nessun nome o dato personale: solo codici delle carte e prezzi.
import { useEffect, useState } from 'react'
import { db, getMeta, setMeta, type CardRec } from '../db'
import { docId, readMyDoc, readPublic, saveMyDoc } from './cloud'
import { fitVariant } from './value'

export const VAPID_PUBLIC = 'BHypXF-FBfBQLonvz1CzPi0kK1TGDkuxSugZjihF0rwKAtB6cOZuvF8S3PEljR9a65ZcoOa46hQPrdP43dEY1mw'

export interface AlertPrefs {
  wishes: boolean // un desiderio scende sotto il tuo prezzo
  risers: boolean // una tua carta sale molto
  sets: boolean // esce un nuovo set Tomodachi Press
}
export const DEFAULT_PREFS: AlertPrefs = { wishes: true, risers: true, sets: true }

const PUSH_KEY = 'pushSub'
const PREFS_KEY = 'alertPrefs'
export const getPrefs = (): AlertPrefs => ({ ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') })
const getSub = () => localStorage.getItem(PUSH_KEY) ?? undefined
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function b64ToBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Le carte da tenere d'occhio (solo Pokémon e Magic: le altre non hanno un listino) */
async function watchList() {
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && o.game !== 'custom')
  const wishes = (await db.wishlist.toArray()).filter((w) => !w.cardKey.startsWith('custom:'))
  const keys = [...new Set([...owned.map((o) => o.cardKey), ...wishes.map((w) => w.cardKey)])]
  const cards = new Map(((await db.cards.bulkGet(keys)).filter(Boolean) as CardRec[]).map((c) => [c.key, c]))
  const ownedMap = new Map(owned.map((o) => [o.cardKey, o.total]))
  const wishMap = new Map(wishes.map((w) => [w.cardKey, w]))
  return keys
    .map((k) => {
      const c = cards.get(k)
      if (!c || c.game === 'custom') return undefined
      const w = wishMap.get(k)
      return { k, g: c.game, a: c.apiId, name: c.name, n: ownedMap.get(k) ?? 0, t: w?.targetPrice, manual: c.manualPrice != null || undefined }
    })
    .filter(Boolean)
}

/** Manda al tuo Firebase l'elenco aggiornato (e l'iscrizione alle notifiche, se attiva) */
export async function pushWatch() {
  const watch = await watchList()
  await saveMyDoc({
    watch,
    push: getSub() ?? null,
    prefs: getPrefs(),
    updatedAt: Date.now(),
  })
  await setMeta('cloudAt', Date.now())
}

/** Prende lo storico dei prezzi salvato ogni giorno da GitHub e lo unisce a quello del telefono */
export async function pullPrices() {
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && o.game !== 'custom').map((o) => o.cardKey)
  const wishes = (await db.wishlist.toArray()).map((w) => w.cardKey).filter((k) => !k.startsWith('custom:'))
  const keys = [...new Set([...owned, ...wishes])]
  if (!keys.length) return
  const docs = await readPublic('prices', keys.map(docId))
  const byDoc = new Map(keys.map((k) => [docId(k), k]))
  for (const [id, data] of docs) {
    const key = byDoc.get(id)
    const pts = (data.points as { d: string; p: number }[] | undefined) ?? []
    if (!key || !pts.length) continue
    const local = (await db.prices.get(key)) ?? { key, points: [] }
    const byDay = new Map(local.points.map((p) => [p.d, p.p]))
    for (const p of pts) if (!byDay.has(p.d)) byDay.set(p.d, p.p)
    const points = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-365).map(([d, p]) => ({ d, p }))
    await db.prices.put({ key, points })
    // il prezzo di oggi preso da GitHub vale come aggiornamento della carta (se è più recente)
    const last = points[points.length - 1]
    const card = await db.cards.get(key)
    const at = new Date(last.d + 'T08:00:00').getTime()
    if (card && card.manualPrice == null && (!card.priceAt || card.priceAt < at)) {
      await db.cards.update(key, { prices: { ...(card.prices ?? {}), [fitVariant(card, 'normal')]: last.p }, priceAt: at })
    }
  }
}

/** All'apertura dell'app, al massimo due volte al giorno; silenzioso se Firebase non risponde */
export async function cloudSync(force = false) {
  const last = (await getMeta<number>('cloudAt')) ?? 0
  if (!force && Date.now() - last < 12 * 3600000) return
  if (!navigator.onLine) return
  try {
    await pushWatch()
    await pullPrices()
  } catch {
    /* Firebase non ancora pronto o offline: riproviamo alla prossima apertura */
  }
}

/** Attiva le notifiche su questo telefono */
export async function enablePush() {
  if (!pushSupported()) throw new Error('Questo browser non supporta le notifiche. Su iPhone installa prima l’app sulla schermata Home.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Permesso negato: riattivalo dalle impostazioni del telefono (Notifiche del browser).')
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) }))
  localStorage.setItem(PUSH_KEY, JSON.stringify(sub))
  await pushWatch()
  window.dispatchEvent(new Event('alertschange'))
}

export async function disablePush() {
  localStorage.removeItem(PUSH_KEY)
  try {
    const reg = await navigator.serviceWorker.ready
    await (await reg.pushManager.getSubscription())?.unsubscribe()
  } catch {
    /* niente da togliere */
  }
  await pushWatch().catch(() => {})
  window.dispatchEvent(new Event('alertschange'))
}

export async function setPrefs(p: AlertPrefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  window.dispatchEvent(new Event('alertschange'))
  await pushWatch().catch(() => {})
}

/** Stato delle notifiche per il Profilo */
export function useAlerts() {
  const read = () => ({ on: !!getSub() && pushSupported() && Notification.permission === 'granted', prefs: getPrefs() })
  const [st, setSt] = useState(read)
  useEffect(() => {
    const fn = () => setSt(read())
    window.addEventListener('alertschange', fn)
    return () => window.removeEventListener('alertschange', fn)
  }, [])
  return st
}

/** Per controllare dal Profilo che il collegamento funzioni */
export async function cloudStatus() {
  const d = await readMyDoc()
  return { ok: true, sent: (d?.sent as Record<string, number> | undefined) ?? {}, lastRun: d?.lastRun as number | undefined }
}
