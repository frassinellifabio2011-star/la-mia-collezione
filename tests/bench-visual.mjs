// Banco di prova del riconoscimento a vista (non fa parte delle prove automatiche: usa la rete).
// Crea foto finte realistiche delle carte vere di un set (sul tavolo, storte, luce diversa, sfocate, JPEG)
// e misura quante volte la carta giusta è prima (top-1) o tra le prime tre (top-3).
// Uso: avvia "npx vite --port 4190" e poi "node tests/bench-visual.mjs" (CHROME = percorso di Chromium)
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:4190/'
const SETS = (process.env.SETS ?? 'sv03.5,sv06').split(',')
const PER_SET = Number(process.env.PER_SET ?? 90)
const PHOTOS = Number(process.env.PHOTOS ?? 40)
const OCR = process.env.OCR === '1'
const IDENT = process.env.IDENT === '1' // tutto il riconoscimento (numero vero + nome + disegno), come nell'app
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {})
const p = await b.newPage()
p.on('pageerror', (e) => console.log('PAGEERR', e.message))
await p.goto(BASE)
await p.waitForTimeout(1500)
const res = await p.evaluate(
  async ({ SETS, PER_SET, PHOTOS, OCR, IDENT }) => {
    const v = await import('/src/lib/visual.ts')
    const rec = OCR || IDENT ? await import('/src/lib/recognize.ts') : undefined
    // generatore casuale ripetibile
    let seed = 12345
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
    const between = (a, b) => a + (b - a) * rnd()
    const cards = []
    for (const id of SETS) {
      const s = await (await fetch(`https://api.tcgdex.net/v2/it/sets/${id}`)).json()
      for (const c of s.cards.slice(0, PER_SET)) if (c.image) cards.push({ key: c.id, name: c.name, num: c.localId, img: `${c.image}/low.webp`, high: `${c.image}/high.webp` })
    }
    const load = (src) =>
      new Promise((ok, ko) => {
        const i = new Image()
        i.crossOrigin = 'anonymous'
        i.onload = () => ok(i)
        i.onerror = ko
        i.src = src
      })
    // una foto finta: carta sul tavolo, storta, luce e colori diversi, sfocata, compressa
    async function fakePhoto(card, hard) {
      const img = await load(card.high)
      const W = 900, H = 1200
      const c = document.createElement('canvas')
      c.width = W
      c.height = H
      const x = c.getContext('2d')
      const bg = [between(30, 220), between(30, 200), between(20, 180)]
      const g = x.createLinearGradient(0, 0, W, H)
      g.addColorStop(0, `rgb(${bg.join(',')})`)
      g.addColorStop(1, `rgb(${bg.map((v) => v * between(0.6, 0.9)).join(',')})`)
      x.fillStyle = g
      x.fillRect(0, 0, W, H)
      for (let i = 0; i < 1500; i++) {
        x.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${between(0.02, 0.08)})`
        x.fillRect(rnd() * W, rnd() * H, between(2, 12), between(1, 4))
      }
      const s = hard ? between(0.45, 0.9) : between(0.65, 0.88)
      const cw = W * s, ch = cw * (88 / 63)
      x.save()
      x.translate(W / 2 + between(-0.1, 0.1) * W * (hard ? 1 : 0.5), H / 2 + between(-0.08, 0.08) * H * (hard ? 1 : 0.5))
      x.rotate(((hard ? between(-9, 9) : between(-4, 4)) * Math.PI) / 180)
      x.filter = `brightness(${between(hard ? 0.65 : 0.85, hard ? 1.3 : 1.15)}) contrast(${between(0.8, 1.2)}) saturate(${between(0.75, 1.25)}) blur(${between(0, hard ? 1.6 : 0.6)}px)`
      x.shadowColor = 'rgba(0,0,0,.45)'
      x.shadowBlur = 25
      x.drawImage(img, -cw / 2, -ch / 2, cw, ch)
      x.restore()
      // dominante di colore della luce (calda o fredda) e riflesso
      x.globalCompositeOperation = 'multiply'
      x.fillStyle = rnd() < 0.5 ? `rgba(255,${between(200, 235)},${between(150, 200)},1)` : `rgba(${between(190, 225)},${between(215, 240)},255,1)`
      x.globalAlpha = between(0.15, hard ? 0.5 : 0.3)
      x.fillRect(0, 0, W, H)
      x.globalCompositeOperation = 'source-over'
      x.globalAlpha = hard ? between(0, 0.25) : 0
      const r = x.createRadialGradient(W * rnd(), H * rnd(), 10, W / 2, H / 2, W * 0.5)
      r.addColorStop(0, 'rgba(255,255,255,1)')
      r.addColorStop(1, 'rgba(255,255,255,0)')
      x.fillStyle = r
      x.fillRect(0, 0, W, H)
      x.globalAlpha = 1
      return new Promise((ok) => c.toBlob(ok, 'image/jpeg', between(0.55, 0.85)))
    }
    if (IDENT) {
      // come un utente che colleziona questi set: una carta posseduta per set (per il confronto a vista di riserva)
      const { db } = await import('/src/db.ts')
      const cat = await import('/src/lib/catalog.ts')
      await cat.ensureSetList('pokemon')
      for (const id of SETS) {
        const setKey = `pokemon:${id}`
        await cat.loadSetCards(setKey)
        const first = await db.cards.where('setKey').equals(setKey).first()
        await db.owned.put({ cardKey: first.key, setKey, game: 'pokemon', qty: { normal: 1 }, total: 1, updatedAt: Date.now() })
      }
    }
    const picks = []
    for (let i = 0; i < PHOTOS; i++) picks.push(cards[Math.floor(rnd() * cards.length)])
    const out = { easy: { top1: 0, top3: 0, n: 0 }, hard: { top1: 0, top3: 0, n: 0 }, ms: 0 }
    const t0 = performance.now()
    for (let i = 0; i < picks.length; i++) {
      const hard = i % 2 === 1
      let photo
      try {
        photo = await fakePhoto(picks[i], hard)
      } catch {
        out.skipped = (out.skipped ?? 0) + 1 // immagine non scaricata: saltiamo la foto
        continue
      }
      if (rec) {
        const r = await rec.readCard(photo)
        const ok = r.num && r.num.replace(/^0+/, '') === picks[i].num.replace(/^0+/, '')
        out[hard ? 'hard' : 'easy'].ocr = (out[hard ? 'hard' : 'easy'].ocr ?? 0) + (ok ? 1 : 0)
      }
      if (IDENT) {
        const t1 = performance.now()
        const r = await rec.identifyPhoto(photo, ['pokemon'])
        const want = picks[i].key
        const o = out[hard ? 'hard' : 'easy']
        o.n++
        const pos = r.cands.findIndex((c) => c.card.apiId === want || c.card.key.endsWith(want))
        if (pos === 0) o.top1++
        if (pos >= 0 && pos < 3) o.top3++
        if (r.sure) o.sure = (o.sure ?? 0) + 1
        if (r.sure && pos !== 0) o.sureWrong = (o.sureWrong ?? 0) + 1
        ;(out.times ??= []).push(performance.now() - t1)
        continue
      }
      const ranked = await v.rankByLook(photo, cards)
      const pos = ranked.findIndex((r) => r.card.key === picks[i].key)
      ;(out.dRight ??= []).push(ranked[pos]?.d)
      ;(out.dWrong ??= []).push(ranked.find((r) => r.card.key !== picks[i].key)?.d)
      const o = out[hard ? 'hard' : 'easy']
      o.n++
      if (pos === 0) o.top1++
      if (pos >= 0 && pos < 3) o.top3++
    }
    out.ms = Math.round((performance.now() - t0) / picks.length)
    out.cards = cards.length
    return out
  },
  { SETS, PER_SET, PHOTOS, OCR, IDENT },
)
const pct = (a, n) => `${Math.round((a / n) * 100)}%`
const q = (xs, k) => { const v = xs.filter((x) => x != null).sort((a, b) => a - b); return v[Math.floor((v.length - 1) * k)]?.toFixed(2) }
if (res.dRight) console.log(`Distanza carta giusta: mediana ${q(res.dRight, 0.5)}, 90% sotto ${q(res.dRight, 0.9)} · miglior carta sbagliata: 10% sotto ${q(res.dWrong, 0.1)}, mediana ${q(res.dWrong, 0.5)}`)
console.log(`Carte candidate: ${res.cards}, foto: ${PHOTOS}, ${res.ms} ms a foto`)
console.log(`Facili:   top-1 ${pct(res.easy.top1, res.easy.n)}  top-3 ${pct(res.easy.top3, res.easy.n)}`)
console.log(`Difficili: top-1 ${pct(res.hard.top1, res.hard.n)}  top-3 ${pct(res.hard.top3, res.hard.n)}`)
if (res.skipped) console.log(`Foto saltate (rete): ${res.skipped}`)
if (IDENT) console.log(`Tempo: mediana ${q(res.times, 0.5)} ms, peggiore ${q(res.times, 1)} ms`)
if (IDENT) console.log(`Sicure: facili ${res.easy.sure ?? 0} (sbagliate ${res.easy.sureWrong ?? 0}), difficili ${res.hard.sure ?? 0} (sbagliate ${res.hard.sureWrong ?? 0})`)
if (OCR) console.log(`Numero letto giusto: facili ${pct(res.easy.ocr ?? 0, res.easy.n)}, difficili ${pct(res.hard.ocr ?? 0, res.hard.n)}`)
await b.close()
