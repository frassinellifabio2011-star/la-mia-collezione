// Archivio dei codici a barre condiviso tra collezionisti (Firebase Firestore, piano gratuito).
// Ognuno aggiunge i codici dei suoi film; chi scansiona lo stesso disco lo ritrova già compilato.
// Si salvano solo codice, titolo, anno, regista e formato: niente nomi, prezzi o dati personali.
// Finché PROJECT_ID è vuoto l'archivio condiviso è spento e l'app usa solo il tuo.
import type { MovieFormat } from '../db'

export const PROJECT_ID = 'la-mia-collezione-codici'
const API_KEY = 'AIzaSyAt9uEmU_t7d8RilcjQzY65Vr9tCVbPjoU'

const base = () => `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/eans`
export const sharedEnabled = () => !!PROJECT_ID && !!API_KEY && localStorage.getItem('shareEans') !== '0'
export const FORMATS: MovieFormat[] = ['bluray', '4k', 'dvd', '3d']

export interface SharedEan {
  title: string
  year?: string
  director?: string
  format?: MovieFormat
}

type Fields = Record<string, { stringValue?: string }>

export async function getShared(ean: string): Promise<SharedEan | undefined> {
  if (!sharedEnabled() || !/^\d{8,14}$/.test(ean)) return undefined
  try {
    const res = await fetch(`${base()}/${ean}?key=${API_KEY}`)
    if (!res.ok) return undefined
    const f = ((await res.json()) as { fields?: Fields }).fields ?? {}
    const title = f.title?.stringValue
    if (!title) return undefined
    const format = f.format?.stringValue as MovieFormat | undefined
    return { title, year: f.year?.stringValue, director: f.director?.stringValue, format: format && FORMATS.includes(format) ? format : undefined }
  } catch {
    return undefined
  }
}

/** Aggiunge il codice all'archivio condiviso (se c'è già, resta quello che c'era) */
export async function shareEan(ean: string, m: SharedEan) {
  if (!sharedEnabled() || !/^\d{8,14}$/.test(ean) || !m.title.trim()) return
  const fields: Fields = { title: { stringValue: m.title.trim().slice(0, 150) } }
  if (m.year && /^\d{4}$/.test(m.year)) fields.year = { stringValue: m.year }
  if (m.director) fields.director = { stringValue: m.director.trim().slice(0, 100) }
  if (m.format) fields.format = { stringValue: m.format }
  try {
    await fetch(`${base()}?documentId=${ean}&key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    })
  } catch {
    /* offline: lo condivideremo la prossima volta che salvi */
  }
}
