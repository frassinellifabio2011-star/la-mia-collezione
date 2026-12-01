// Disegna una griglia di carte in un'immagine PNG da condividere (WhatsApp, Vinted, Kyub…).
import type { CardLike } from '../components/CardImage'
import { db } from '../db'
import { downloadBlob } from './backup'

export interface ShareItem {
  card: CardLike
  line1: string // es. "025 Pikachu"
  line2?: string // es. "×2 · 1,20 €"
  badge?: string // es. "×3"
}

const W = 1080
const COLS = 4
const PAD = 48
const GAP = 22
const CARD_W = (W - PAD * 2 - GAP * (COLS - 1)) / COLS
const CARD_H = CARD_W * (88 / 63)
const TEXT_H = 62
const PER_PAGE = 20 // 4 × 5

const C = {
  bg: '#0b0c0f', // tema Spazio: le carte risaltano sul nero
  surface: '#16181d',
  text: '#f2f2f0',
  muted: '#9ba0a7',
  accent: '#f2f2f0',
  gold: '#e9b02a',
}

async function imageFor(card: CardLike): Promise<HTMLImageElement | null> {
  const photoKey = card.photoKey ?? (card.hasPhoto ? card.key : undefined)
  const sources: string[] = []
  if (photoKey) {
    const rec = await db.images.get(photoKey)
    if (rec) sources.push(URL.createObjectURL(rec.blob))
  }
  if (card.img) sources.push(card.img)
  if (card.imgAlt) sources.push(card.imgAlt)
  for (const src of sources) {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const i = new Image()
      i.crossOrigin = 'anonymous' // serve per poter esportare l'immagine
      i.onload = () => resolve(i)
      i.onerror = () => resolve(null)
      i.src = src
    })
    if (img) return img
  }
  return null
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text
  let t = text
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1)
  return t + '…'
}

async function renderPage(title: string, subtitle: string, items: ShareItem[], page: number, pages: number): Promise<Blob> {
  await document.fonts?.ready
  const rows = Math.ceil(items.length / COLS)
  const HEAD = 170
  const FOOT = 90
  const H = HEAD + rows * (CARD_H + TEXT_H + GAP) - GAP + FOOT
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const display = "'Michroma', 'Segoe UI', sans-serif"
  const body = "'IBM Plex Sans', 'Segoe UI', sans-serif"

  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, W, H)

  // intestazione
  ctx.fillStyle = C.accent
  roundRect(ctx, PAD, 52, 10, 70, 5)
  ctx.fill()
  ctx.fillStyle = C.text
  ctx.font = `400 40px ${display}`
  ctx.fillText(fitText(ctx, title.toUpperCase(), W - PAD * 2 - 30), PAD + 28, 96)
  ctx.fillStyle = C.muted
  ctx.font = `500 26px ${body}`
  ctx.fillText(fitText(ctx, subtitle + (pages > 1 ? ` · ${page}/${pages}` : ''), W - PAD * 2 - 30), PAD + 28, 134)

  // carte
  const imgs = await Promise.all(items.map((it) => imageFor(it.card)))
  items.forEach((it, i) => {
    const col = i % COLS
    const row = Math.floor(i / COLS)
    const x = PAD + col * (CARD_W + GAP)
    const y = HEAD + row * (CARD_H + TEXT_H + GAP)
    ctx.save()
    roundRect(ctx, x, y, CARD_W, CARD_H, 12)
    ctx.clip()
    const img = imgs[i]
    if (img) {
      // riempie la cella mantenendo le proporzioni
      const s = Math.max(CARD_W / img.width, CARD_H / img.height)
      const w = img.width * s
      const h = img.height * s
      ctx.drawImage(img, x + (CARD_W - w) / 2, y + (CARD_H - h) / 2, w, h)
    } else {
      ctx.fillStyle = C.surface
      ctx.fillRect(x, y, CARD_W, CARD_H)
      ctx.fillStyle = C.accent
      ctx.font = `400 32px ${display}`
      ctx.textAlign = 'center'
      ctx.fillText(it.card.num, x + CARD_W / 2, y + CARD_H / 2)
      ctx.fillStyle = C.text
      ctx.font = `500 20px ${body}`
      ctx.fillText(fitText(ctx, it.card.name, CARD_W - 20), x + CARD_W / 2, y + CARD_H / 2 + 34)
      ctx.textAlign = 'left'
    }
    ctx.restore()
    if (it.badge) {
      ctx.font = `400 20px ${display}`
      const bw = ctx.measureText(it.badge).width + 22
      ctx.fillStyle = C.accent
      roundRect(ctx, x + CARD_W - bw - 8, y + 8, bw, 36, 18)
      ctx.fill()
      ctx.fillStyle = '#050608'
      ctx.fillText(it.badge, x + CARD_W - bw + 3, y + 35)
    }
    ctx.fillStyle = C.text
    ctx.font = `600 22px ${body}`
    ctx.fillText(fitText(ctx, it.line1, CARD_W), x, y + CARD_H + 30)
    if (it.line2) {
      ctx.fillStyle = C.muted
      ctx.font = `500 19px ${body}`
      ctx.fillText(fitText(ctx, it.line2, CARD_W), x, y + CARD_H + 55)
    }
  })

  // piè di pagina
  ctx.fillStyle = C.muted
  ctx.font = `500 22px ${body}`
  ctx.fillText(`La Mia Collezione · ${new Date().toLocaleDateString('it-IT')}`, PAD, H - 36)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Immagine non creata'))), 'image/png'))
}

export const MAX_SHARE = 120 // oltre diventa un elenco troppo lungo da guardare

/** Crea le immagini (20 carte l'una) e apre il menu "Condividi" del telefono, oppure le scarica sul PC */
export async function shareAsImages(title: string, subtitle: string, items: ShareItem[]) {
  const list = items.slice(0, MAX_SHARE)
  const pages = Math.ceil(list.length / PER_PAGE)
  const blobs: Blob[] = []
  for (let p = 0; p < pages; p++) blobs.push(await renderPage(title, subtitle, list.slice(p * PER_PAGE, (p + 1) * PER_PAGE), p + 1, pages))
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const files = blobs.map((b, i) => new File([b], `${slug}${pages > 1 ? `-${i + 1}` : ''}.png`, { type: 'image/png' }))
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, title })
      return { shared: true, count: files.length, truncated: items.length > MAX_SHARE }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return { shared: false, count: 0, truncated: false }
    }
  }
  files.forEach((f) => downloadBlob(f, f.name))
  return { shared: false, count: files.length, truncated: items.length > MAX_SHARE }
}
