// Lettura della struttura delle immagini "Condividi" di Kyub (le tue liste possedute /
// scambiabili / mancanti): griglia di 4 carte per riga, etichetta "17 - Nome…" sotto
// ogni carta, titoli di sezione ("Regular", "Timeshifted"…) tra le righe.
// Funzioni pure sui pixel: girano nel browser (canvas) e nei test (node).

export interface Pixels {
  data: Uint8ClampedArray | Uint8Array
  width: number
  height: number
  channels: number // 4 nel browser, 3 o 4 in node
}
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export type KyubList = 'possedute' | 'scambiabili' | 'mancanti'
export interface KyubSlot {
  card: Rect // l'immagine della carta
  label: Rect // "17 - Staurikos…"
  badge: Rect // angolo in basso a sinistra, dove Kyub mette "×2"
  section?: Rect // titolo di sezione sopra questa riga (se c'è)
}
export interface KyubPage {
  list?: KyubList
  slots: KyubSlot[]
  sections: { rect: Rect; beforeY: number }[]
}

function px(p: Pixels, x: number, y: number) {
  const i = (y * p.width + x) * p.channels
  return [p.data[i], p.data[i + 1], p.data[i + 2]] as const
}
const dist = (a: readonly number[], b: readonly number[]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

/** Il colore del titolo dice di che lista si tratta: bianco, verde o rosso */
function listFromTitle(p: Pixels, bg: readonly number[], s: number): KyubList | undefined {
  let r = 0,
    g = 0,
    b = 0,
    n = 0
  for (let y = Math.round(40 * s); y < Math.round(95 * s); y++)
    for (let x = Math.round(40 * s); x < Math.round(400 * s); x += 2) {
      const c = px(p, x, y)
      if (dist(c, bg) > 200) {
        r += c[0]
        g += c[1]
        b += c[2]
        n++
      }
    }
  if (n < 30) return undefined
  r /= n
  g /= n
  b /= n
  if (g > r + 40 && g > b + 20) return 'scambiabili'
  if (r > g + 60 && r > b + 60) return 'mancanti'
  if (r > 170 && g > 170 && b > 170) return 'possedute'
  return undefined
}

/** Trova carte, etichette e titoli di sezione in uno screenshot di Kyub */
export function analyzeKyub(p: Pixels): KyubPage {
  const s = p.width / 1080 // le immagini di Kyub sono larghe 1080: scaliamo se diverse
  const bg = px(p, 3, Math.round(p.height / 2))
  const cols = [49, 303, 557, 810].map((x) => [Math.round(x * s), Math.round((x + 221) * s)] as const)
  const top = Math.round(110 * s)
  const bottom = p.height - Math.round(70 * s)

  // per ogni colonna: quali righe contengono "qualcosa" (carta o riquadro vuoto)
  const busy = (x0: number, x1: number, y: number, thr: number) => {
    let n = 0,
      tot = 0
    for (let x = x0 + 12; x < x1 - 12; x += 3) {
      tot++
      if (dist(px(p, x, y), bg) > thr) n++
    }
    return n / tot
  }
  // 1) le righe: le troviamo in qualsiasi colonna (le carte di una riga sono allineate)
  const minH = 240 * s,
    maxH = 340 * s
  const found: { y: number; h: number }[] = []
  for (const [x0, x1] of cols) {
    let start = -1
    for (let y = top; y <= bottom; y++) {
      const on = y < bottom && busy(x0, x1, y, 14) > 0.6
      if (on && start < 0) start = y
      if (!on && start >= 0) {
        const h = y - start
        if (h >= minH && h <= maxH) found.push({ y: start, h })
        start = -1
      }
    }
  }
  // le carte della stessa riga si sovrappongono in verticale: le raggruppiamo e
  // prendiamo come riferimento quelle viste per intero (le più alte)
  const groups: { y: number; h: number }[][] = []
  for (const f of found.sort((a, b) => a.y - b.y)) {
    const g = groups.find((g) => g.some((o) => f.y < o.y + o.h - 20 * s && o.y < f.y + f.h - 20 * s))
    if (g) g.push(f)
    else groups.push([f])
  }
  const rows = groups.map((g) => {
    const best = Math.max(...g.map((o) => o.h))
    const full = g.filter((o) => o.h >= best - 6 * s)
    const y = Math.min(...full.map((o) => o.y))
    return { y, h: best }
  })
  // 2) in ogni riga, c'è una carta in una colonna se sotto c'è la sua etichetta (testo chiaro)
  const slots: KyubSlot[] = []
  for (const r of rows) {
    const end = r.y + r.h
    for (const [x0, x1] of cols) {
      const label = { x: Math.max(0, x0 - Math.round(8 * s)), y: end + Math.round(14 * s), w: x1 - x0 + Math.round(16 * s), h: Math.round(50 * s) }
      let bright = 0
      for (let y = label.y; y < Math.min(p.height, label.y + label.h); y += 2)
        for (let x = label.x; x < label.x + label.w; x += 2) if (dist(px(p, x, y), bg) > 250) bright++
      if (bright < 15) continue
      slots.push({
        card: { x: x0, y: r.y, w: x1 - x0, h: r.h },
        label,
        badge: { x: x0 + Math.round(10 * s), y: end - Math.round(62 * s), w: Math.round(80 * s), h: Math.round(52 * s) },
      })
    }
  }
  slots.sort((a, b) => a.card.y - b.card.y || a.card.x - b.card.x)

  // titoli di sezione: righe di testo a sinistra che non sono etichette né carte
  const rowsTop = [...new Set(slots.map((sl) => sl.card.y))]
  const covered = (y: number) => slots.some((sl) => y >= sl.card.y - 4 && y <= sl.label.y + sl.label.h)
  const sections: { rect: Rect; beforeY: number }[] = []
  let start = -1
  for (let y = top - Math.round(10 * s); y <= bottom; y++) {
    let text = false
    if (!covered(y)) for (let x = Math.round(40 * s); x < Math.round(700 * s) && !text; x += 2) if (dist(px(p, x, y), bg) > 250) text = true
    if (text && start < 0) start = y
    if (!text && start >= 0) {
      if (y - start > 18 * s) {
        const beforeY = rowsTop.find((r) => r > y) ?? Infinity
        sections.push({ rect: { x: Math.round(36 * s), y: start - Math.round(8 * s), w: Math.round(700 * s), h: y - start + Math.round(16 * s) }, beforeY })
      }
      start = -1
    }
  }
  // ogni carta appartiene all'ultima sezione sopra di lei
  for (const sl of slots) {
    const sec = sections.filter((sc) => sc.rect.y < sl.card.y).pop()
    if (sec) sl.section = sec.rect
  }
  return { list: listFromTitle(p, bg, s), slots, sections }
}

/** "17 - Staurikosaurus pri…" → numero e nome (senza i puntini) */
export function parseLabel(text: string): { num?: string; name?: string } {
  const t = text
    .replace(/[\r\n]+/g, ' ')
    .replace(/[|]/g, '1')
    .replace(/\s+/g, ' ')
    .trim()
  const m = t.match(/^([A-Za-z]{0,3}\s?\d{1,3}\s?[A-Za-z]{0,3})\s*(?:[-–—~]\s*(.*))?$/)
  // alcune carte hanno solo il nome (es. "Evil Cuphead", "Hourglass - …")
  if (!m) {
    const name = t.replace(/(\.{2,}|…)\s*$/, '').replace(/\s*[-–—]\s*$/, '').trim()
    return /[A-Za-z]{3,}/.test(name) ? { name } : {}
  }
  let num = m[1].replace(/\s/g, '').toUpperCase()
  // il lettore confonde a volte O/0 e I/1 dentro i numeri
  num = num.replace(/^([A-Z]*)([0-9OIl]+)([A-Z]*)$/, (_, a: string, d: string, b: string) => a + d.replace(/O/g, '0').replace(/[Il]/g, '1') + b)
  const name = m[2]?.replace(/(\.{2,}|…)\s*$/, '').trim() || undefined
  return { num, name }
}

/** "×2" nell'angolo della carta (solo nelle scambiabili) */
export function parseBadge(text: string): number | undefined {
  const m = text.replace(/\s/g, '').match(/[x×X*]([2-9])/)
  return m ? Number(m[1]) : undefined
}

/** Ordine naturale: prima i numeri semplici, poi i gruppi con prefisso/suffisso (P, PR, TS, LS, S…) */
export function numSortKey(num: string): [string, number, string] {
  const m = num.match(/^([A-Za-z]*)(\d+)([A-Za-z]*)(.*)$/)
  if (!m) return ['~' + num, 0, '']
  const group = (m[1] + '|' + m[3]).toUpperCase()
  return [group === '|' ? '' : group, Number(m[2]), m[4]]
}
export function compareNums(a: string, b: string) {
  const ka = numSortKey(a),
    kb = numSortKey(b)
  return ka[0].localeCompare(kb[0]) || ka[1] - kb[1] || ka[2].localeCompare(kb[2])
}

// La "×" del bollino di Kyub (pixel bianchi, a scala 1080)
const X_MARK = [
  '###......##.',
  '####....####',
  '.####..####.',
  '..########..',
  '...######...',
  '....####....',
  '...######...',
  '..########..',
  '.####..####.',
  '####....####',
  '###......##.',
]

/**
 * Cerca il bollino "×N" nell'angolo della carta confrontando la forma della "×" (sempre
 * identica) invece di leggerla: il disegno della carta dietro confonderebbe il lettore.
 * Restituisce il riquadro della cifra da leggere, oppure undefined se il bollino non c'è.
 */
const TWO = [
  '.....###....',
  '..########..',
  '.##########.',
  '#####.#####.',
  '###.....####',
  '####.....####',
  '.........####',
  '.........####',
  '........####.',
  '........####.',
  '.......####..',
  '......####...',
  '.....####....',
  '....####.....',
  '....####.....',
  '...####......',
  '..####.......',
  '.#####.......',
  '############.',
  '############.',
  '############.',
]

/** Miglior posizione di una forma (pixel bianchi) dentro un riquadro: punteggio da -1 a 1 */
function matchShape(p: Pixels, r: Rect, shape: string[], maxX = r.w) {
  const s = p.width / 1080
  const white = (x: number, y: number) => {
    const c = px(p, Math.min(p.width - 1, Math.round(x)), Math.min(p.height - 1, Math.round(y)))
    return c[0] > 205 && c[1] > 205 && c[2] > 205
  }
  const th = shape.length,
    tw = Math.max(...shape.map((l) => l.length))
  let best = { score: -1, x: 0, y: 0 }
  for (let oy = 0; (oy + th + 1) * s < r.h; oy++)
    for (let ox = 0; (ox + tw + 1) * s < maxX; ox++) {
      let on = 0,
        onTot = 0,
        off = 0,
        offTot = 0
      for (let ty = -1; ty <= th; ty++)
        for (let tx = -1; tx <= tw; tx++) {
          const w = white(r.x + (ox + tx) * s, r.y + (oy + ty) * s)
          if (shape[ty]?.[tx] === '#') {
            onTot++
            if (w) on++
          } else {
            offTot++
            if (w) off++
          }
        }
      const score = on / onTot - off / offTot
      if (score > best.score) best = { score, x: ox, y: oy }
    }
  return best
}

/**
 * Cerca il bollino "×N" nell'angolo della carta confrontando la forma della "×" (sempre
 * identica) invece di leggerla: il disegno della carta dietro confonderebbe il lettore.
 * Restituisce il numero di copie (2 se la cifra è un "2", altrimenti `sure: false`).
 */
export function findBadge(p: Pixels, r: Rect): { qty: number; sure: boolean } | undefined {
  const s = p.width / 1080
  const x = matchShape(p, r, X_MARK, r.w * 0.6)
  if (x.score < 0.62) return undefined
  const digit = { x: Math.round(r.x + (x.x + X_MARK[0].length) * s), y: Math.round(r.y + Math.max(0, x.y - 10) * s), w: Math.round(24 * s), h: Math.round(34 * s) }
  const two = matchShape(p, digit, TWO)
  return { qty: 2, sure: two.score > 0.55 }
}

