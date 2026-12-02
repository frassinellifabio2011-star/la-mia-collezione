// Ricerca "intelligente": tollera gli errori di battitura, capisce i numeri delle carte
// e dà un punteggio per ordinare i risultati (prima il nome esatto, poi l'inizio, poi i quasi uguali).
// Niente import: si prova da solo (tests/fuzzy.test.mts).

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim()

export interface Query {
  words: string[] // parole del nome
  nums: string[] // numeri di carta ("199", "199/165", "tg05")
  raw: string
}

const isNum = (w: string) => /^\d+(\/\d+)?$/.test(w) || (/\d/.test(w) && /^[a-z]{1,4}\d+[a-z]?$/.test(w))

export function parseQuery(q: string): Query {
  const raw = norm(q)
  const parts = raw.split(/\s+/).filter(Boolean)
  return { words: parts.filter((w) => !isNum(w)), nums: parts.filter(isNum), raw }
}

/** Distanza tra due parole (inserimenti, cancellazioni, sostituzioni, lettere scambiate), si ferma oltre max */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const prev2: number[] = []
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1)
      cur.push(v)
      rowMin = Math.min(rowMin, v)
    }
    if (rowMin > max) return max + 1
    prev2.splice(0, prev2.length, ...prev)
    prev = cur
  }
  return prev[b.length]
}

/** Quanto una parola cercata somiglia alla parola migliore del testo (0 = per niente, 1 = uguale) */
function wordScore(q: string, words: string[]): number {
  let best = 0
  for (const w of words) {
    if (w === q) return 1
    if (w.startsWith(q)) best = Math.max(best, q.length >= 2 ? 0.85 : 0.5)
    else if (q.length >= 3 && w.includes(q)) best = Math.max(best, 0.6)
    else if (q.length >= 4) {
      // errori di battitura: 1 lettera da 4 lettere in su, 2 da 7 in su; vale anche per l'inizio della parola
      const max = q.length >= 7 ? 2 : 1
      const d = Math.min(editDistance(q, w, max), w.length > q.length ? editDistance(q, w.slice(0, q.length), max) : max + 1)
      if (d <= max) best = Math.max(best, d === 1 ? 0.55 : 0.4)
    }
  }
  return best
}

/** Il numero della carta corrisponde? "199" va bene per "199", "0199" e "199/165"; "199/165" vuole entrambi */
export function numMatches(qn: string, num?: string, total?: number | string) {
  if (!num) return false
  const strip = (x: string) => x.replace(/^0+(?=\d)/, '')
  const [a, b] = qn.split('/')
  const n = norm(num)
  if (strip(a) !== strip(n) && a !== n) return false
  return !b || total == null || strip(b) === strip(String(total))
}

/**
 * Punteggio di un testo per la ricerca (0 = non corrisponde).
 * Tutte le parole cercate devono esserci (anche con un errore); i numeri devono corrispondere al numero della carta.
 */
export function scoreText(q: Query, text: string | undefined, num?: string, total?: number | string): number {
  if (!q.words.length && !q.nums.length) return 0
  for (const n of q.nums) if (!numMatches(n, num, total) && !(text && norm(text).split(/\s+/).includes(n))) return 0
  if (!q.words.length) return num ? 0.9 : 0
  if (!text) return 0
  const t = norm(text)
  const words = t.split(/\s+/)
  let sum = 0
  for (const w of q.words) {
    const s = wordScore(w, words)
    if (!s) return 0
    sum += s
  }
  let score = sum / q.words.length
  const qName = q.words.join(' ')
  if (t === qName) score += 0.5 // nome identico
  else if (t.startsWith(qName)) score += 0.2
  return score
}

/** Comodo per i filtri: il testo corrisponde alla ricerca? */
export const fuzzyMatches = (text: string | undefined, q: string) => scoreText(parseQuery(q), text) > 0
