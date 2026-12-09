// Etichette NFC: appoggi il telefono sull'adesivo (sul raccoglitore, sulla scatola, dietro un pezzo unico)
// e si apre quella pagina dell'app. La scrittura usa Web NFC (Chrome su Android); altrove si copia
// l'indirizzo e lo si scrive con un'app come NFC Tools PRO.
import { deleteExtra, getExtra, listExtras, putExtra } from './extras'

export type NfcKind = 'binder' | 'unique' | 'deck' | 'box' | 'set' | 'list' | 'card' | 'shortcut'
export interface NfcTarget {
  id: string // "binder:…", "unique:…", "via:/rapido"
  kind: NfcKind
  label: string
  path: string // percorso nell'app (dopo il #)
}
export interface NfcTag extends NfcTarget {
  at: number
  locked?: boolean
}

export const LISTS: NfcTarget[] = [
  { id: 'via:/liste?tab=desideri', kind: 'list', label: 'Desideri', path: '/liste?tab=desideri' },
  { id: 'via:/liste', kind: 'list', label: 'Mancolista', path: '/liste' },
  { id: 'via:/liste?tab=doppie', kind: 'list', label: 'Doppie', path: '/liste?tab=doppie' },
  { id: 'via:/fiera/lista', kind: 'list', label: 'Lista per la fiera', path: '/fiera/lista' },
]
export const SHORTCUTS: NfcTarget[] = [
  { id: 'via:/rapido', kind: 'shortcut', label: 'Inserimento rapido', path: '/rapido' },
  { id: 'via:/fiera', kind: 'shortcut', label: 'Modalità fiera', path: '/fiera' },
  { id: 'via:/riconosci', kind: 'shortcut', label: 'Riconosci dalla foto', path: '/riconosci' },
]

export const pathFor = (id: string) =>
  id.startsWith('box:') ? `/scatola/${encodeURIComponent(id.slice(4))}` : id.startsWith('set:') ? `/set/${encodeURIComponent(id.slice(4))}` : id.startsWith('deck:') ? `/mazzo/${id.slice(5)}` : id.startsWith('binder:') ? `/raccoglitori?apri=${encodeURIComponent(id)}` : id.startsWith('unique:') ? `/unici?apri=${encodeURIComponent(id)}` : id.replace(/^via:/, '')

/** Indirizzo completo dell'app per una pagina (quello che finisce sull'etichetta) */
export function appUrl(path: string) {
  return `${location.origin}${location.pathname.replace(/index\.html$/, '')}#${path}`
}

/** L'indirizzo scritto sull'etichetta: la pagina più un segno per contare quante volte la usi */
export function tagUrl(t: NfcTarget) {
  return appUrl(`${t.path}${t.path.includes('?') ? '&' : '?'}nfc=${encodeURIComponent(t.id)}`)
}

export const nfcSupported = () => typeof window !== 'undefined' && 'NDEFReader' in window

interface NDEFRecordLike {
  recordType: string
  data?: DataView
  encoding?: string
}
interface NDEFReaderLike {
  scan?(options?: { signal?: AbortSignal }): Promise<void>
  onreading?: ((e: { message: { records: NDEFRecordLike[] }; serialNumber?: string }) => void) | null
  onreadingerror?: (() => void) | null
  write(message: { records: { recordType: string; data: string }[] }, options?: { signal?: AbortSignal; overwrite?: boolean }): Promise<void>
  makeReadOnly?(options?: { signal?: AbortSignal }): Promise<void>
}

/** Scrive l'indirizzo sull'etichetta (aspetta che la avvicini); se richiesto la blocca in sola lettura */
export async function writeTag(url: string, opts: { lock?: boolean; signal?: AbortSignal } = {}) {
  const Reader = (window as unknown as { NDEFReader: new () => NDEFReaderLike }).NDEFReader
  const r = new Reader()
  await r.write({ records: [{ recordType: 'url', data: url }] }, { signal: opts.signal, overwrite: true })
  if (opts.lock) {
    if (!r.makeReadOnly) throw new Error('Questo telefono non sa bloccare le etichette: usa NFC Tools PRO')
    await r.makeReadOnly({ signal: opts.signal })
  }
}

export type ReadResult =
  | { kind: 'mine'; url: string; path: string; id?: string }
  | { kind: 'other'; text: string }
  | { kind: 'empty' }

/** Capisce cosa c'è scritto: un indirizzo di questa app (e quale pagina), altro, o niente */
export function decodeTag(records: { recordType: string; text?: string }[]): ReadResult {
  const r = records.find((x) => x.text)
  if (!r?.text) return { kind: 'empty' }
  const text = r.text.trim()
  const base = appUrl('')
  if (text.startsWith(base)) {
    const path = text.slice(base.length) || '/'
    const q = path.indexOf('?')
    const id = q >= 0 ? (new URLSearchParams(path.slice(q + 1)).get('nfc') ?? undefined) : undefined
    return { kind: 'mine', url: text, path: id ? path.replace(/[?&]nfc=[^&]*/, '').replace(/\?$/, '') : path, id }
  }
  return { kind: 'other', text }
}

/** Legge la prossima etichetta che avvicini (Chrome su Android) */
export async function readTag(signal: AbortSignal): Promise<ReadResult> {
  const Reader = (window as unknown as { NDEFReader: new () => NDEFReaderLike }).NDEFReader
  const r = new Reader()
  await r.scan!({ signal })
  return new Promise((ok, fail) => {
    r.onreading = (e) => {
      const recs = e.message.records.map((x) => {
        let text: string | undefined
        if (x.data && ['url', 'absolute-url', 'text'].includes(x.recordType)) text = new TextDecoder(x.encoding || 'utf-8').decode(x.data)
        return { recordType: x.recordType, text }
      })
      ok(decodeTag(recs))
    }
    r.onreadingerror = () => fail(Object.assign(new Error('Non riesco a leggere questa etichetta: riprova tenendola ferma'), { name: 'ReadError' }))
    signal.addEventListener('abort', () => fail(Object.assign(new Error('Lettura annullata'), { name: 'AbortError' })))
  })
}

/** Quante volte hai usato un'etichetta (record a parte, così riscriverla non azzera il conto) */
export interface NfcUse {
  n: number
  last: number
}
export async function countUse(id: string) {
  const k = `x:nfcuse:${id}`
  const old = await getExtra<NfcUse>(k)
  await putExtra(k, { n: (old?.n ?? 0) + 1, last: Date.now() })
}
export async function loadUses() {
  return new Map((await listExtras<NfcUse>('x:nfcuse:')).map((x) => [x.key.slice('x:nfcuse:'.length), x.v]))
}

/** Messaggio comprensibile per gli errori di Web NFC */
export function nfcError(e: unknown) {
  const name = (e as { name?: string })?.name
  if (name === 'AbortError') return 'Scrittura annullata'
  if (name === 'NotAllowedError') return 'Permesso NFC negato: consentilo dalle impostazioni del sito in Chrome'
  if (name === 'NotSupportedError') return 'Il telefono non riesce a usare l’NFC: è acceso nelle impostazioni?'
  if (name === 'NetworkError') return 'Etichetta allontanata troppo presto o non scrivibile: riprova tenendola ferma'
  return (e as Error)?.message || 'Scrittura non riuscita'
}

/** Le etichette scritte (sincronizzate: un record "x:nfc:…" per etichetta) */
export async function loadTags(): Promise<NfcTag[]> {
  return (await listExtras<NfcTag>('x:nfc:')).map((x) => x.v).sort((a, b) => b.at - a.at)
}
export async function rememberTag(t: NfcTarget, locked?: boolean) {
  await putExtra(`x:nfc:${t.id}`, { ...t, at: Date.now(), locked: locked || undefined })
}
export async function forgetTag(id: string) {
  await deleteExtra(`x:nfc:${id}`)
}
