// Etichette NFC: appoggi il telefono sull'adesivo (sul raccoglitore, sulla scatola, dietro un pezzo unico)
// e si apre quella pagina dell'app. La scrittura usa Web NFC (Chrome su Android); altrove si copia
// l'indirizzo e lo si scrive con un'app come NFC Tools PRO.
import { deleteExtra, listExtras, putExtra } from './extras'

export type NfcKind = 'binder' | 'unique' | 'deck' | 'shortcut'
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

export const SHORTCUTS: NfcTarget[] = [
  { id: 'via:/rapido', kind: 'shortcut', label: 'Inserimento rapido', path: '/rapido' },
  { id: 'via:/fiera', kind: 'shortcut', label: 'Modalità fiera', path: '/fiera' },
  { id: 'via:/fiera/lista', kind: 'shortcut', label: 'Lista per la fiera', path: '/fiera/lista' },
  { id: 'via:/riconosci', kind: 'shortcut', label: 'Riconosci dalla foto', path: '/riconosci' },
]

export const pathFor = (id: string) =>
  id.startsWith('deck:') ? `/mazzo/${id.slice(5)}` : id.startsWith('binder:') ? `/raccoglitori?apri=${encodeURIComponent(id)}` : id.startsWith('unique:') ? `/unici?apri=${encodeURIComponent(id)}` : id.replace(/^via:/, '')

/** Indirizzo completo dell'app per una pagina (quello che finisce sull'etichetta) */
export function appUrl(path: string) {
  return `${location.origin}${location.pathname.replace(/index\.html$/, '')}#${path}`
}

export const nfcSupported = () => typeof window !== 'undefined' && 'NDEFReader' in window

interface NDEFReaderLike {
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
