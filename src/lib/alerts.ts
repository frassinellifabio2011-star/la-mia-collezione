// Avvisi sul telefono e storico dei prezzi dal tuo Firebase.
// L'app manda al tuo Firebase l'elenco delle carte da tenere d'occhio (quelle che hai e i desideri
// con il tuo prezzo). Ogni mattina GitHub scarica i prezzi, li salva nello storico e, se serve,
// ti manda una notifica. Nessun nome o dato personale: solo codici delle carte e prezzi.
import { useEffect, useState } from 'react'
import { db, getMeta, setMeta, type CardRec } from '../db'
import { docId, readMyDoc, readPublic, saveMyDoc } from './cloud'
import { maybeNoIt } from './langPriceCore'
import { learnedText } from './seen'
import { fitVariant, mainLang, usOf } from './value'

export const VAPID_PUBLIC = 'BHypXF-FBfBQLonvz1CzPi0kK1TGDkuxSugZjihF0rwKAtB6cOZuvF8S3PEljR9a65ZcoOa46hQPrdP43dEY1mw'

export interface AlertPrefs {
  wishes: boolean // un desiderio scende sotto il tuo prezzo
  risers: boolean // una tua carta sale molto
  sets: boolean // esce un nuovo set Tomodachi Press
  ebay: boolean // un desiderio in vendita su eBay sotto il tuo prezzo
}
export const DEFAULT_PREFS: AlertPrefs = { wishes: true, risers: true, sets: true, ebay: true }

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
  const sets = new Map((await db.sets.bulkGet([...new Set([...cards.values()].map((c) => c.setKey))])).filter(Boolean).map((s) => [s!.key, s!]))
  const ownedMap = new Map(owned.map((o) => [o.cardKey, o.total]))
  // investimenti con un obiettivo di vendita (non le gradate: il loro prezzo non è quello del listino)
  const sellAt = new Map(owned.filter((o) => o.inv?.target != null && !o.lots?.some((l) => l.grade)).map((o) => [o.cardKey, o.inv!.target!]))
  const wishMap = new Map(wishes.map((w) => [w.cardKey, w]))
  return keys
    .map((k) => {
      const c = cards.get(k)
      if (!c || c.game === 'custom') return undefined
      const w = wishMap.get(k)
      // num e tot servono al cacciatore di affari per riconoscere la carta negli annunci (es. 199/165)
      return { k, g: c.game, a: c.apiId, name: c.name, n: ownedMap.get(k) ?? 0, t: w?.targetPrice, manual: c.manualPrice != null || undefined, w: w ? 1 : undefined, num: w ? c.num : undefined, tot: w ? sets.get(c.setKey)?.official : undefined, s: sellAt.get(k), en: maybeNoIt(c.apiId) || undefined, u: c.game === 'pokemon' ? usOf(c) : undefined }
    })
    .filter(Boolean)
}

/** Manda al tuo Firebase l'elenco aggiornato (e l'iscrizione alle notifiche, se attiva) */
/** Sigillati: i desideri (con il prezzo a cui li compreresti) e i set dei tuoi sigillati, per l'allarme ristampa */
async function sealedWatch() {
  const { listExtras } = await import('./extras')
  const wishes = (await listExtras<{ id: number; name: string; target?: number; shop?: number }>('x:sealwish:')).map((x) => x.v)
  const mine = (await db.uniques.where('kind').equals('sigillato').toArray()).filter((u) => u.cmExp != null)
  const sets = new Map<number, { e: number; name: string; n: number }>()
  for (const u of mine) {
    const s = sets.get(u.cmExp!) ?? { e: u.cmExp!, name: u.franchise || u.title, n: 0 }
    s.n += u.qty ?? 1
    sets.set(u.cmExp!, s)
  }
  return {
    sw: wishes.map((w) => ({ id: w.id, name: w.name, t: w.target ?? null, shop: w.shop ?? null })),
    so: [...sets.values()],
  }
}

export async function pushWatch() {
  const watch = await watchList()
  const sealed = await sealedWatch()
  const { gradedWatch } = await import('./graded')
  const gr = await gradedWatch()
  const { listRules, pullRuleOff } = await import('./rules')
  await pullRuleOff().catch(() => undefined) // prima le spente da Telegram, poi mandiamo l'elenco
  const rules = await listRules()
  const { watchedStrategies } = await import('./strategy')
  const strats = await watchedStrategies()
  // quanti investimenti hai: il 1° del mese arriva l'avviso del piano del mese
  const inv = (await db.owned.filter((o) => !!o.inv && o.total > 0).count()) + (await db.uniques.filter((u) => !!u.inv).count())
  await saveMyDoc({
    watch,
    pf: learnedText(), // stime corrette con i prezzi visti da te
    lg: mainLang(), // in che lingua sono i prezzi da confrontare
    ...sealed,
    inv,
    gr,
    push: getSub() ?? null,
    rules: JSON.stringify(rules),
    strats: JSON.stringify(strats),
    prefs: getPrefs(),
    updatedAt: Date.now(),
  })
  await setMeta('cloudAt', Date.now())
  // widget della Home: spedizioni ferme e da preparare (le sa solo il telefono)
  const { widgetKey, widgetTodo } = await import('./widget')
  if (widgetKey()) await saveMyDoc({ wTodo: JSON.stringify(await widgetTodo()) }).catch(() => undefined)
  // riassunto della collezione per le domande al bot di Telegram (solo se è collegato)
  const { uploadAsk } = await import('./telegram')
  await uploadAsk().catch(() => undefined)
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
    // lo storico salvato era di un altro prodotto Cardmarket (collegamento corretto dopo): non mescoliamo
    const mine = await db.cards.get(key)
    if (mine?.cmFixed && data.cm !== mine.cmId) continue
    const local = (await db.prices.get(key)) ?? { key, points: [] }
    const byDay = new Map(local.points.map((p) => [p.d, p.p]))
    for (const p of pts) if (!byDay.has(p.d)) byDay.set(p.d, p.p)
    const points = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-365).map(([d, p]) => ({ d, p }))
    await db.prices.put({ key, points })
    // il prezzo di oggi preso da GitHub vale come aggiornamento della carta (se è più recente)
    const last = points[points.length - 1]
    const card = await db.cards.get(key)
    const at = new Date(last.d + 'T08:00:00').getTime()
    // (le carte Pokémon hanno già il listino ufficiale, con tutte le versioni: vedi autoPrices.ts)
    if (card && card.manualPrice == null && (card.game !== 'pokemon' || card.apiId.startsWith('jp-') || !card.priceAt) && (!card.priceAt || card.priceAt < at)) {
      await db.cards.update(key, { prices: { ...(card.prices ?? {}), [fitVariant(card, 'normal')]: last.p }, priceAt: at })
    }
  }
}

/** All'apertura dell'app, al massimo due volte al giorno; silenzioso se Firebase non risponde */
const WATCH_V = 10 // 10: prezzo americano delle carte vecchie; 9: lingua dei prezzi; 8: strategie; 7: le tue regole; 2: i desideri hanno anche numero e set, per il cacciatore di affari su eBay; 3: obiettivi di vendita; 4: sigillati; 5: piano del mese; 6: gradate
export async function cloudSync(force = false) {
  if ((await getMeta<number>('watchV')) !== WATCH_V) force = true
  const last = (await getMeta<number>('cloudAt')) ?? 0
  if (!force && Date.now() - last < 12 * 3600000) return
  if (!navigator.onLine) return
  try {
    await pushWatch()
    await setMeta('watchV', WATCH_V)
    await pullPrices()
    await pullDeals()
    const { pullGraded } = await import('./graded')
    await pullGraded().catch(() => undefined)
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

// ---------- affari su eBay (li trova GitHub ogni 3 ore, vedi scripts/ebay-deals.mjs) ----------
export interface EbayDeal {
  k: string // carta
  name: string
  id: string
  title: string
  p: number
  ship: number
  tot: number // prezzo + spedizione
  url: string
  img?: string | null
  cond?: string | null
  grade?: 'NM' | 'EX' | 'GD' | 'PO' | null // condizioni dichiarate dal venditore
  lang?: string | null // lingua della carta, se è scritta nell'annuncio
  auction?: boolean
  ends?: string | null
  from?: string | null
  seller?: { fb: number | null; n: number | null } | null
  lim: number // la soglia usata
  why: 't' | 'm' // 't' = il tuo prezzo, 'm' = 25% sotto il mercato
  mkt?: number | null
}
const DEALS_KEY = 'ebayDeals'

/** Legge gli affari trovati dal tuo Firebase e li tiene sul telefono */
export async function pullDeals() {
  const d = await readMyDoc()
  if (!d) return
  await setMeta(DEALS_KEY, { at: (d.dealsAt as number | undefined) ?? 0, list: (d.deals as EbayDeal[] | undefined) ?? [], active: d.dealsAt != null })
}

/** Affari per la pagina Desideri: quelli salvati subito, poi aggiornati da Firebase */
export function useEbayDeals() {
  const [st, setSt] = useState<{ at: number; list: EbayDeal[]; active: boolean }>()
  useEffect(() => {
    let alive = true
    const load = () => getMeta<{ at: number; list: EbayDeal[]; active: boolean }>(DEALS_KEY).then((v) => alive && setSt(v ?? { at: 0, list: [], active: false }))
    load()
    if (navigator.onLine) pullDeals().then(load, () => {})
    return () => {
      alive = false
    }
  }, [])
  return st
}
