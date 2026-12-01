// Blu-ray, 4K, DVD: dati del film da Wikipedia (gratis, senza registrazione).
import { addTombstones, db, getMeta, setMeta, type MovieFormat, type MovieRec } from '../db'
import { savePhoto } from './uniques'
import { getShared, shareEan } from './sharedEan'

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
  await rememberEan(rec)
  navigator.storage?.persist?.().catch(() => {})
  return rec.key
}

export async function deleteMovie(key: string) {
  const m = await db.movies.get(key)
  if (m) await rememberEan(m) // se lo rivedi (es. l'hai venduto), lo riconosciamo subito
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

// ---------- archivio dei codici a barre ----------
// Ogni codice che incontri (film salvati, tolti, cercati) resta qui con titolo e formato:
// la volta dopo il film si riconosce da solo. In più chiediamo all'archivio libero
// Open Products Facts, che conosce parte dei Blu-ray e DVD in commercio.
export interface EanInfo {
  title: string
  year?: string
  director?: string
  format?: MovieFormat
  source: 'collezione' | 'archivio' | 'condiviso' | 'open-products-facts'
}
type EanBook = Record<string, Omit<EanInfo, 'source'>>

async function book(): Promise<EanBook> {
  return (await getMeta<EanBook>('eanBook')) ?? {}
}

export async function rememberEan(m: Pick<MovieRec, 'ean' | 'title' | 'year' | 'director' | 'format'>) {
  if (!m.ean || !m.title) return
  const b = await book()
  b[m.ean] = { title: m.title, year: m.year, director: m.director, format: m.format }
  await setMeta('eanBook', b)
  void shareEan(m.ean, { title: m.title, year: m.year, director: m.director, format: m.format })
}

/** Formato e titolo pulito da un nome commerciale ("Il Gladiatore [Blu-ray] (Steelbook)") */
export function cleanProductName(name: string): { title: string; format?: MovieFormat } {
  const fmt: MovieFormat | undefined = /\b(4k|uhd|ultra hd)\b/i.test(name)
    ? '4k'
    : /\b3d\b/i.test(name)
      ? '3d'
      : /blu[\s-]?ray|\bbd\b/i.test(name)
        ? 'bluray'
        : /\bdvd\b/i.test(name)
          ? 'dvd'
          : undefined
  const title = name
    .replace(/[[(][^\])]*(blu[\s-]?ray|dvd|4k|uhd|steelbook|edizione|edition|import|ita|region)[^\])]*[\])]/gi, '')
    .replace(/\b(blu[\s-]?ray|dvd|4k ultra hd|4k|uhd|steelbook|3d)\b/gi, '')
    .replace(/\s*[-–|:]\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return { title: title || name.trim(), format: fmt }
}

/** Cosa sappiamo di questo codice a barre */
export async function lookupEan(ean: string): Promise<EanInfo | undefined> {
  const code = ean.trim()
  if (code.length < 8) return undefined
  const mine = await db.movies.where('ean').equals(code).first()
  if (mine) return { title: mine.title, year: mine.year, director: mine.director, format: mine.format, source: 'collezione' }
  const known = (await book())[code]
  if (known) return { ...known, source: 'archivio' }
  const shared = await getShared(code)
  if (shared) return { ...shared, source: 'condiviso' }
  try {
    const res = await fetch(`https://world.openproductsfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_it,generic_name`)
    if (res.ok) {
      const d: { status?: number; product?: { product_name?: string; product_name_it?: string; generic_name?: string } } = await res.json()
      const name = d.product?.product_name_it || d.product?.product_name || d.product?.generic_name
      if (d.status === 1 && name) {
        const c = cleanProductName(name)
        return { title: c.title, format: c.format, source: 'open-products-facts' }
      }
    }
  } catch {
    /* offline o archivio irraggiungibile */
  }
  return undefined
}

// ---------- titolo dalla foto della copertina ----------
type OcrLine = { text: string; confidence: number; bbox: { y0: number; y1: number } }

/** Legge la copertina e restituisce le scritte più grandi (di solito il titolo) */
export async function readCoverTitle(file: Blob, onProgress?: (p: number) => void): Promise<string[]> {
  const { createWorker, PSM } = await import('tesseract.js')
  const worker = await createWorker('ita+eng', 1, {
    logger: (m: { status: string; progress: number }) => m.status === 'recognizing text' && onProgress?.(m.progress),
  })
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * scale)
    c.height = Math.round(bmp.height * scale)
    const ctx = c.getContext('2d')!
    ctx.filter = 'grayscale(1) contrast(1.4)'
    ctx.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    const { data } = await worker.recognize(c, {}, { blocks: true })
    const lines: OcrLine[] = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
    return lines
      .map((l) => ({ text: l.text.replace(/[^\p{L}\p{N}' :&-]/gu, ' ').replace(/\s+/g, ' ').trim(), h: l.bbox.y1 - l.bbox.y0, conf: l.confidence }))
      .filter((l) => l.conf > 45 && (l.text.match(/\p{L}/gu)?.length ?? 0) >= 3)
      .sort((a, b) => b.h - a.h)
      .slice(0, 3)
      .map((l) => l.text)
  } finally {
    await worker.terminate()
  }
}
