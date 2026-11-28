// Google Drive: cartella nascosta dell'app (appDataFolder).
// Solo questa app può leggerla: non vede né tocca gli altri tuoi file su Drive.
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
export const DATA_FILE = 'collezione.json'
const IMG_PREFIX = 'img_'

// ---------- ID cliente Google (pubblico, non è una password) ----------
const BUILT_IN_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
// se l'app ha già l'ID giusto, un ID incollato a mano in passato (magari sbagliato) va dimenticato
if (BUILT_IN_CLIENT_ID) localStorage.removeItem('googleClientId')

export function getClientId(): string {
  return BUILT_IN_CLIENT_ID || localStorage.getItem('googleClientId') || ''
}
export function setClientId(id: string) {
  if (id.trim()) localStorage.setItem('googleClientId', id.trim())
  else localStorage.removeItem('googleClientId')
}

// ---------- accesso (Google Identity Services) ----------
interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
}
interface TokenClient {
  requestAccessToken: (o?: { prompt?: string }) => void
  callback: (r: TokenResponse) => void
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (c: {
            client_id: string
            scope: string
            callback: (r: TokenResponse) => void
            error_callback?: (e: { type: string }) => void
          }) => TokenClient
          revoke: (token: string, done?: () => void) => void
        }
      }
    }
  }
}

let gisPromise: Promise<void> | null = null
function loadGis() {
  gisPromise ??= new Promise((resolve, reject) => {
    if (window.google?.accounts) return resolve()
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      gisPromise = null
      reject(new Error('Non riesco a contattare Google: sei offline?'))
    }
    document.head.appendChild(s)
  })
  return gisPromise
}

const TOKEN_KEY = 'driveToken'
export function getToken(): string | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as { v: string; exp: number } | null
    return t && t.exp > Date.now() + 60_000 ? t.v : null
  } catch {
    return null
  }
}
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
}

/** Chiede l'accesso a Google Drive (va chiamata dopo un tocco: apre la finestra di Google) */
export async function connect(interactive: boolean): Promise<string> {
  const clientId = getClientId()
  if (!clientId) throw new Error('Manca l’ID cliente Google')
  await loadGis()
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error ?? 'Accesso negato'))
        localStorage.setItem(TOKEN_KEY, JSON.stringify({ v: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 }))
        localStorage.setItem('driveConnected', '1')
        resolve(r.access_token)
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Finestra di Google chiusa' : 'Accesso non riuscito')),
    })
    client.requestAccessToken({ prompt: interactive ? '' : 'none' })
  })
}

export function disconnect() {
  const t = getToken()
  if (t) window.google?.accounts.oauth2.revoke(t)
  clearToken()
  localStorage.removeItem('driveConnected')
}
export const wasConnected = () => localStorage.getItem('driveConnected') === '1'

// ---------- chiamate a Drive ----------
export class AuthError extends Error {}

async function call(url: string, init: RequestInit = {}) {
  const token = getToken()
  if (!token) throw new AuthError('Accesso a Google scaduto')
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } })
  if (res.status === 401) {
    clearToken()
    throw new AuthError('Accesso a Google scaduto')
  }
  if (!res.ok) throw new Error(`Google Drive: errore ${res.status}`)
  return res
}

export interface DriveFile {
  id: string
  name: string
}

export async function listFiles(): Promise<DriveFile[]> {
  const out: DriveFile[] = []
  let page: string | undefined
  do {
    const q = new URLSearchParams({ spaces: 'appDataFolder', fields: 'nextPageToken,files(id,name)', pageSize: '1000' })
    if (page) q.set('pageToken', page)
    const r = await (await call(`${API}/files?${q}`)).json()
    out.push(...r.files)
    page = r.nextPageToken
  } while (page)
  return out
}

export async function download(id: string): Promise<Response> {
  return call(`${API}/files/${id}?alt=media`)
}

export async function upload(name: string, body: Blob, existingId?: string): Promise<string> {
  if (existingId) {
    const r = await call(`${UPLOAD}/files/${existingId}?uploadType=media&fields=id`, { method: 'PATCH', body })
    return (await r.json()).id
  }
  const boundary = 'collezione' + Math.random().toString(36).slice(2)
  const meta = JSON.stringify({ name, parents: ['appDataFolder'] })
  const multipart = new Blob(
    [`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${body.type || 'application/octet-stream'}\r\n\r\n`, body, `\r\n--${boundary}--`],
  )
  const r = await call(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  })
  return (await r.json()).id
}

export async function remove(id: string) {
  await call(`${API}/files/${id}`, { method: 'DELETE' })
}

// le foto sono file separati: si caricano una volta sola e poi non cambiano più
export const imageFileName = (key: string) => IMG_PREFIX + key.replace(/[^a-zA-Z0-9_-]/g, '_')
export const isImageFile = (name: string) => name.startsWith(IMG_PREFIX)
