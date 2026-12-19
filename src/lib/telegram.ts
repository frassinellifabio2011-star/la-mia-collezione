// Bot di Telegram (idea 62), lato app: collegamento con un codice, cosa può fare il bot, foto in arrivo.
// Il servizio del bot è in servizi/bot (Vercel); qui si parla con Firebase (il documento di questo telefono) e con il bot.
import { BOT_URL } from './ask'
import type { Where } from './purchasesCore'
import { readMyDoc, saveMyDoc, saveMyFields, session } from './cloud'

export interface TgOpt {
  foto: boolean
  domande: boolean
  avvisi: boolean
  settimana: boolean
}
export const DEFAULT_OPT: TgOpt = { foto: true, domande: true, avvisi: true, settimana: false }

/** Arrivata dal bot: una foto, oppure un acquisto scritto a parole (q = nome della carta) */
export interface TgItem {
  id: string
  at: number
  q?: string
  buy?: { p: number; n: number; w?: Where }
}

export interface TgState {
  linked: boolean
  code?: string
  exp?: number
  opt: TgOpt
  ai: boolean
  inbox: TgItem[]
}

const LINKED = 'tg-linked'
export const tgLinkedHere = () => localStorage.getItem(LINKED) === '1'

export async function tgState(): Promise<TgState> {
  const d = (await readMyDoc()) ?? {}
  const tg = (d.tg ?? {}) as { chat?: number; code?: string; exp?: number; opt?: Partial<TgOpt>; ai?: boolean }
  const linked = !!tg.chat
  if (linked) localStorage.setItem(LINKED, '1')
  else localStorage.removeItem(LINKED)
  return { linked, code: tg.code, exp: tg.exp, opt: { ...DEFAULT_OPT, ...tg.opt }, ai: !!tg.ai, inbox: ((d.tgIn ?? []) as TgState['inbox']).filter((x) => Date.now() - x.at < 7 * 86400000) }
}

/** Codice da mandare al bot: 4 cifre e 2 lettere, vale 10 minuti */
export async function newCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const r = crypto.getRandomValues(new Uint32Array(3))
  const code = `${String(r[0] % 10000).padStart(4, '0')}-${L[r[1] % L.length]}${L[r[2] % L.length]}`
  const exp = Date.now() + 10 * 60000
  await saveMyFields({ 'tg.code': code, 'tg.exp': exp })
  return { code, exp }
}

export const setOpt = (opt: TgOpt) => saveMyFields({ 'tg.opt': opt })
export const setTgAi = (on: boolean) => saveMyFields({ 'tg.ai': on })

export async function unlink() {
  await saveMyFields({ 'tg.chat': undefined, tgIn: undefined, askJson: undefined })
  localStorage.removeItem(LINKED)
}

/** Il riassunto della collezione per le domande al bot (solo se il bot è collegato e le domande sono accese) */
export async function uploadAsk(force = false) {
  // serve anche al widget della Home: stessa fotografia della collezione
  if (!force && !tgLinkedHere() && !localStorage.getItem('widget-key')) return
  const { buildAdvice, buildSnap } = await import('./ask')
  const [snap, advice] = await Promise.all([buildSnap(), buildAdvice().catch(() => undefined)])
  snap.advice = advice
  await saveMyDoc({ askJson: JSON.stringify(snap) })
}

export async function botInfo(): Promise<{ ok: boolean; username: string | null; ai: boolean } | undefined> {
  if (!BOT_URL) return undefined
  return fetch(`${BOT_URL}/api/info`)
    .then((r) => r.json())
    .catch(() => undefined)
}

export async function fetchPhoto(id: string): Promise<Blob> {
  const s = await session()
  const r = await fetch(`${BOT_URL}/api/foto?id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${s.idToken}` } })
  if (!r.ok) throw new Error(r.status === 410 ? 'Foto non più disponibile' : 'Non riesco a scaricare la foto')
  return r.blob()
}

export async function dropPhotos(ids: string[]) {
  const s = await session()
  await fetch(`${BOT_URL}/api/foto`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.idToken}` }, body: JSON.stringify({ ids }) })
}
