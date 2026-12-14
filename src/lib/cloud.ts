// Collegamento al tuo Firebase (progetto la-mia-collezione-codici), senza librerie:
// - un accesso anonimo per questo dispositivo (nessuna email né password)
// - lettura e scrittura su Firestore con le API web
// Serve agli avvisi sul telefono e allo storico dei prezzi salvato ogni giorno da GitHub.
import { PROJECT_ID } from './sharedEan'

export const API_KEY = 'AIzaSyAt9uEmU_t7d8RilcjQzY65Vr9tCVbPjoU'
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`

// ---------- accesso anonimo ----------
interface Session {
  uid: string
  idToken: string
  refreshToken: string
  exp: number
}
const KEY = 'cloudSession'

function load(): Session | undefined {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '') as Session
  } catch {
    return undefined
  }
}

/** Il "documento" di questo dispositivo su Firebase: lo crea la prima volta */
export async function session(): Promise<Session> {
  const s = load()
  if (s && s.exp - Date.now() > 60_000) return s
  if (s?.refreshToken) {
    const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: s.refreshToken }),
    })
    if (r.ok) {
      const d = (await r.json()) as { id_token: string; refresh_token: string; expires_in: string; user_id: string }
      const next = { uid: d.user_id, idToken: d.id_token, refreshToken: d.refresh_token, exp: Date.now() + Number(d.expires_in) * 1000 }
      localStorage.setItem(KEY, JSON.stringify(next))
      return next
    }
  }
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true }),
  })
  if (!r.ok) throw new Error('Accesso a Firebase non riuscito (accesso anonimo attivo?)')
  const d = (await r.json()) as { localId: string; idToken: string; refreshToken: string; expiresIn: string }
  const next = { uid: d.localId, idToken: d.idToken, refreshToken: d.refreshToken, exp: Date.now() + Number(d.expiresIn) * 1000 }
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}

// ---------- Firestore ----------
type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } }

export function toFs(v: unknown): FsValue {
  if (v == null) return { nullValue: null }
  if (typeof v === 'string') return { stringValue: v }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } }
  return { mapValue: { fields: Object.fromEntries(Object.entries(v as object).filter(([, x]) => x !== undefined).map(([k, x]) => [k, toFs(x)])) } }
}

export function fromFs(v: FsValue | undefined): unknown {
  if (!v) return undefined
  if ('stringValue' in v) return v.stringValue
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return v.doubleValue
  if ('booleanValue' in v) return v.booleanValue
  if ('nullValue' in v) return null
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(fromFs)
  return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, fromFs(x)]))
}

/** Aggiorna i campi indicati del documento di questo dispositivo (gli altri restano com'erano) */
export async function saveMyDoc(data: Record<string, unknown>) {
  const s = await session()
  const mask = Object.keys(data)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join('&')
  const res = await fetch(`${DOCS}/users/${s.uid}?${mask}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.idToken}` },
    body: JSON.stringify({ fields: (toFs(data) as { mapValue: { fields: Record<string, FsValue> } }).mapValue.fields }),
  })
  if (!res.ok) throw new Error(`Firebase: ${res.status}`)
}

/** Come saveMyDoc, ma per campi dentro una mappa ("tg.opt"): gli altri campi della mappa restano com'erano.
 *  Un valore undefined cancella il campo. */
export async function saveMyFields(fields: Record<string, unknown>) {
  const s = await session()
  const body: Record<string, unknown> = {}
  for (const [path, v] of Object.entries(fields)) {
    if (v === undefined) continue
    const parts = path.split('.')
    let o = body
    for (const p of parts.slice(0, -1)) o = (o[p] ??= {}) as Record<string, unknown>
    o[parts[parts.length - 1]] = v
  }
  const mask = Object.keys(fields)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join('&')
  const res = await fetch(`${DOCS}/users/${s.uid}?${mask}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.idToken}` },
    body: JSON.stringify({ fields: (toFs(body) as { mapValue: { fields?: Record<string, FsValue> } }).mapValue.fields ?? {} }),
  })
  if (!res.ok) throw new Error(`Firebase: ${res.status}`)
}

export async function readMyDoc(): Promise<Record<string, unknown> | undefined> {
  const s = await session()
  const res = await fetch(`${DOCS}/users/${s.uid}`, { headers: { Authorization: `Bearer ${s.idToken}` } })
  if (res.status === 404) return undefined
  if (!res.ok) throw new Error(`Firebase: ${res.status}`)
  const d = (await res.json()) as { fields?: Record<string, FsValue> }
  return fromFs({ mapValue: { fields: d.fields } }) as Record<string, unknown>
}

/** Legge molti documenti pubblici in una volta (es. lo storico dei prezzi) */
export async function readPublic(collection: string, ids: string[]): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>()
  for (let i = 0; i < ids.length; i += 100) {
    const names = ids.slice(i, i + 100).map((id) => `projects/${PROJECT_ID}/databases/(default)/documents/${collection}/${id}`)
    const res = await fetch(`${DOCS}:batchGet?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documents: names }),
    })
    if (!res.ok) continue
    const rows = (await res.json()) as { found?: { name: string; fields?: Record<string, FsValue> } }[]
    for (const r of rows) {
      if (!r.found) continue
      out.set(r.found.name.split('/').pop()!, fromFs({ mapValue: { fields: r.found.fields } }) as Record<string, unknown>)
    }
  }
  return out
}

/** Le chiavi delle carte diventano nomi di documento validi ("/" non è ammesso) */
export const docId = (cardKey: string) => cardKey.replace(/\//g, '__')
