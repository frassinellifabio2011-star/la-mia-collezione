// Blu-ray, 4K, DVD: dati del film da Wikipedia (gratis, senza registrazione).
import { addTombstones, db, type MovieFormat, type MovieRec } from '../db'
import { savePhoto } from './uniques'

export const FORMAT_LABEL: Record<MovieFormat, string> = {
  bluray: 'Blu-ray',
  '4k': '4K UHD',
  dvd: 'DVD',
  '3d': 'Blu-ray 3D',
}
export const EDITIONS = ['Standard', 'Steelbook', 'Limited / Collector', 'Slipcover', 'Cofanetto']
export const CONDITIONS = ['Sigillato', 'Come nuovo', 'Usato']

const uid = () => Math.random().toString(36).slice(2, 10)

export async function saveMovie(data: Omit<MovieRec, 'key' | 'addedAt' | 'updatedAt'> & { key?: string }) {
  const old = data.key ? await db.movies.get(data.key) : undefined
  const now = Date.now()
  const rec: MovieRec = { ...data, key: data.key ?? `movie:${uid()}`, addedAt: old?.addedAt ?? now, updatedAt: now }
  const removed = (old?.photos ?? []).filter((p) => !rec.photos.includes(p))
  await db.transaction('rw', db.movies, db.images, async () => {
    if (removed.length) await db.images.bulkDelete(removed)
    await db.movies.put(rec)
  })
  await addTombstones(removed)
  navigator.storage?.persist?.().catch(() => {})
  return rec.key
}

export async function deleteMovie(key: string) {
  const m = await db.movies.get(key)
  await db.transaction('rw', db.movies, db.images, async () => {
    if (m) await db.images.bulkDelete(m.photos)
    await db.movies.delete(key)
  })
  await addTombstones([key, ...(m?.photos ?? [])])
}

/** Hai già questo codice a barre? */
export async function findByEan(ean: string) {
  return db.movies.where('ean').equals(ean.trim()).first()
}

export const movieValue = (m: MovieRec) => m.value ?? m.paid ?? 0

// ---------- ricerca su Wikipedia ----------
export interface FilmHit {
  id: string // es. "it:Il gladiatore"
  title: string
  year?: string
  director?: string
  description?: string
  image?: string
}

interface WikiPage {
  title: string
  index: number
  description?: string
  thumbnail?: { source: string }
}

/** Cerca un film su Wikipedia in italiano: titolo, anno, regista e immagine */
export async function searchFilms(q: string): Promise<FilmHit[]> {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `${q} film`,
    gsrlimit: '10',
    prop: 'pageimages|description',
    piprop: 'thumbnail',
    pithumbsize: '600',
    format: 'json',
    origin: '*',
  })
  const res = await fetch(`https://it.wikipedia.org/w/api.php?${params}`)
  if (!res.ok) throw new Error('Wikipedia non risponde')
  const data: { query?: { pages: Record<string, WikiPage> } } = await res.json()
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => a.index - b.index)
  return pages
    .filter((p) => /\b(film|serie|cortometraggio|miniserie|animazione)\b/i.test(p.description ?? ''))
    .map((p) => {
      const d = p.description ?? ''
      const year = d.match(/\b(19|20)\d{2}\b/)?.[0]
      const director = d.match(/diretto da (.+?)(?:,| e |$)/)?.[1]
      return {
        id: `it:${p.title}`,
        title: p.title.replace(/\s*\((film|serie televisiva)[^)]*\)\s*$/i, ''),
        year,
        director,
        description: d,
        image: p.thumbnail?.source,
      }
    })
}

/** Scarica l'immagine del film e la salva nella collezione (così resta anche offline) */
export async function saveCoverFromUrl(url: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Immagine non disponibile')
  return savePhoto(await res.blob())
}

/** Link per controllare i prezzi */
export function movieLinks(m: Pick<MovieRec, 'title' | 'format' | 'edition' | 'ean'>) {
  const q = encodeURIComponent(
    [m.title, FORMAT_LABEL[m.format], m.edition && m.edition !== 'Standard' ? m.edition.split(' ')[0] : ''].filter(Boolean).join(' '),
  )
  return [
    { label: 'eBay venduti', url: `https://www.ebay.it/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1` },
    { label: 'eBay', url: `https://www.ebay.it/sch/i.html?_nkw=${q}` },
    { label: 'Vinted', url: `https://www.vinted.it/catalog?search_text=${q}` },
    { label: 'Amazon', url: `https://www.amazon.it/s?k=${m.ean ? m.ean : q}` },
    { label: 'Subito', url: `https://www.subito.it/annunci-italia/vendita/usato/?q=${q}` },
  ]
}
