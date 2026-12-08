// Il "cervello" del riconoscimento da foto, senza foto e senza database (si prova da solo: tests/identify.test.mts).
// Dal testo letto sulla carta ricava le ipotesi possibili (set + numero), ma tiene SOLO quelle che esistono:
// - il totale stampato (025/198) deve essere il numero di carte di un set vero
// - il numero non può superare le carte di quel set
// - una sigla (SVI, PAL, FDN…) conta solo se è la sigla di un set vero
// Il lettore confonde spesso lettere e cifre simili (O↔0, I↔1, S↔5, B↔8…): proviamo le varianti
// e teniamo quelle che corrispondono a un set reale. Così un "120" dei punti vita non diventa mai un numero di carta.

export interface SetInfo {
  key: string
  game: string
  official?: number // carte stampate nel totale (le "198" di 025/198)
  total: number // carte del set, segrete comprese
  code?: string // sigla stampata sulla carta
}

export interface Hypothesis {
  setKey: string
  num: string // come stampato, senza zeri davanti (es. "25", "TG5")
  score: number
  why: string[] // es. ["numero 25/198", "sigla SVI"]
  printed?: string // come l'abbiamo letto, per mostrarlo
}

/** Cifre scambiate per lettere dal lettore */
const AS_DIGIT: Record<string, string> = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', T: '7', Z: '2', S: '5', B: '8', G: '6', A: '4' }
/** Lettere scambiate per cifre */
const AS_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '4': 'A', '5': 'S', '6': 'G', '7': 'T', '8': 'B' }
/** Prefissi dei numeri speciali (Trainer Gallery, Galarian Gallery, Shiny Vault, Radiant Collection, promo) */
const PREFIXES = ['SWSH', 'HGSS', 'TG', 'GG', 'SV', 'RC', 'SM', 'XY', 'BW', 'DP', 'SH', 'H']
const WORDS = new Set(['EN', 'IT', 'DE', 'FR', 'ES', 'JP', 'PT', 'HP', 'GX', 'EX', 'THE', 'AND', 'VS', 'LV', 'NO', 'ILLUS'])

const clean = (t: string) =>
  t
    .toUpperCase()
    .replace(/[|\\¦]/g, '/')
    .replace(/(\d)\s*[lI]\s*(\d)/g, '$1/$2')
    .replace(/\s*\/\s*/g, '/')

/** Le letture possibili di un pezzo di numero ("1O2" → 102, "TGO5" → TG5, "S5" → 55) */
export function numVariants(raw: string): string[] {
  const out = new Set<string>()
  const r = raw.toUpperCase()
  for (const p of ['', ...PREFIXES]) {
    if (!r.startsWith(p)) continue
    const rest = r.slice(p.length)
    if (!rest || rest.length > 4) continue
    const digits = rest.replace(/[A-Z]/g, (ch) => AS_DIGIT[ch] ?? '#')
    if (/^\d+$/.test(digits)) out.add(p + String(Number(digits)))
  }
  return [...out]
}

/** Sigle lette sulla carta, con le cifre riportate a lettere ("5VI" → "SVI") */
export function codeVariants(text: string): string[] {
  const t = clean(text)
  const out = new Set<string>()
  for (const w of t.match(/\b[A-Z0-9]{2,5}\b/g) ?? []) {
    if (!/[A-Z]/.test(w) || WORDS.has(w)) continue
    const fixed = w.replace(/[0-9]/g, (d) => AS_LETTER[d] ?? d)
    for (const c of [w, fixed]) {
      out.add(c)
      // "SVIIT": sigla attaccata alla lingua
      for (const lang of ['EN', 'IT', 'DE', 'FR', 'ES']) if (c.length > 3 && c.endsWith(lang)) out.add(c.slice(0, -2))
    }
  }
  return [...out]
}

/** Frazioni lette (numero/totale), con tutte le varianti plausibili */
export function fractions(text: string): { n: string; t: number; tRaw: string; printed: string }[] {
  const t = clean(text)
  const out: { n: string; t: number; tRaw: string; printed: string }[] = []
  for (const m of t.matchAll(/([A-Z0-9]{1,6})\/([A-Z0-9]{2,5})/g)) {
    const [printed, a, b] = m
    for (const n of numVariants(a))
      for (const d of numVariants(b)) {
        const tn = Number(d.replace(/\D/g, ''))
        if (tn >= 10 && tn <= 600) out.push({ n, t: tn, tRaw: d, printed })
      }
  }
  return out
}

/** Numeri isolati (Magic "0123", o "SVI 025"): contano solo insieme a una sigla vera */
export function loneNumbers(text: string): { n: string; padded: boolean }[] {
  const t = clean(text).replace(/[A-Z0-9]+\/[A-Z0-9]+/g, ' ') // le frazioni le guardiamo a parte
  const out = new Map<string, boolean>()
  for (const w of t.match(/\b[A-Z]{0,4}[0-9OISBZG]{1,4}\b/g) ?? []) {
    if (!/\d/.test(w)) continue
    const padded = /^[0O]\d/.test(w.replace(/^[A-Z]+(?=[0-9O])/, ''))
    for (const v of numVariants(w)) out.set(v, (out.get(v) ?? false) || padded)
  }
  return [...out].map(([n, padded]) => ({ n, padded }))
}

const numOf = (n: string) => Number(n.replace(/\D/g, ''))
const prefixOf = (n: string) => n.replace(/\d+$/, '')

/**
 * Le ipotesi possibili, solo con set e numeri che esistono, dalla più probabile.
 * `texts`: i testi letti nelle varie zone della carta (la fascia in basso pesa di più).
 */
export function hypotheses(texts: { text: string; bottom?: boolean }[], sets: SetInfo[]): Hypothesis[] {
  const byCode = new Map<string, SetInfo[]>()
  for (const s of sets) if (s.code) byCode.set(s.code.toUpperCase(), [...(byCode.get(s.code.toUpperCase()) ?? []), s])
  const byOfficial = new Map<number, SetInfo[]>()
  for (const s of sets) {
    const k = s.official || s.total
    byOfficial.set(k, [...(byOfficial.get(k) ?? []), s])
  }

  const codes = new Set<string>()
  for (const { text } of texts) for (const c of codeVariants(text)) if (byCode.has(c)) codes.add(c)
  const codeSets = new Set([...codes].flatMap((c) => byCode.get(c)!.map((s) => s.key)))

  const best = new Map<string, Hypothesis>()
  const put = (s: SetInfo, num: string, score: number, why: string[], printed?: string) => {
    const k = `${s.key}|${num}`
    const old = best.get(k)
    if (!old || old.score < score) best.set(k, { setKey: s.key, num, score, why, printed })
  }
  const fits = (s: SetInfo, n: string) => {
    const v = numOf(n)
    if (!prefixOf(n)) return v >= 1 && v <= Math.max(s.total, s.official ?? 0)
    return v >= 1 && v <= 400 // numeri con prefisso (TG05, GG12, SV045): il limite lo controlla l'elenco delle carte
  }

  for (const { text, bottom } of texts) {
    for (const f of fractions(text)) {
      const special = prefixOf(f.tRaw) // TG05/TG30: il totale è della galleria, non del set
      const candidates = special ? sets.filter((s) => codeSets.has(s.key) || !s.code) : byOfficial.get(f.t) ?? []
      for (const s of candidates) {
        if (special && prefixOf(f.n) !== special) continue
        if (!fits(s, f.n)) continue
        const exact = !special && s.official === f.t
        const hasCode = codeSets.has(s.key)
        if (special && !hasCode) continue // galleria senza sigla: troppo vago
        const ambiguity = special ? 1 : (byOfficial.get(f.t)?.length ?? 1)
        let score = (exact ? 6 : 4) + (bottom ? 1 : 0) - Math.min(3, Math.log2(ambiguity))
        const why = [`numero ${f.n}/${f.tRaw}`]
        if (hasCode) {
          score += 10
          why.push(`sigla ${s.code}`)
        }
        put(s, f.n, score, why, f.printed)
      }
    }
    // numero da solo + sigla vera (Magic e carte recenti): solo nella fascia in basso, dove non ci sono i punti vita,
    // e il numero deve stare nel set. Gli zeri davanti ("0123") sono tipici del numero di collezione.
    if (codeSets.size && bottom) {
      for (const { n, padded } of loneNumbers(text)) {
        for (const key of codeSets) {
          const s = sets.find((x) => x.key === key)!
          if (!fits(s, n)) continue
          put(s, n, 6 + (padded ? 2 : 0), [`numero ${n}`, `sigla ${s.code}`])
        }
      }
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score)
}

/** I set suggeriti anche senza numero valido: sigla letta, o totale che corrisponde (per il confronto a vista) */
export function hintedSets(texts: { text: string }[], sets: SetInfo[]): string[] {
  const out = new Set<string>()
  const codes = new Set(texts.flatMap(({ text }) => codeVariants(text)))
  for (const s of sets) if (s.code && codes.has(s.code.toUpperCase())) out.add(s.key)
  for (const { text } of texts) for (const f of fractions(text)) for (const s of sets) if ((s.official || s.total) === f.t) out.add(s.key)
  return [...out]
}

const normName = (s: string) =>
  s
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()

function close(a: string, b: string) {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1 || a.length < 4) return false
  // al massimo una lettera diversa ogni 5
  const max = Math.max(1, Math.floor(a.length / 5))
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)))
    prev = cur
  }
  return prev[b.length] <= max
}

/** Quanto il nome della carta compare nel testo letto (0 = per niente, 1 = tutto) */
export function nameMatch(name: string, text: string): number {
  const words = normName(name)
    .split(' ')
    .filter((w) => w.length >= 3 && !['EX', 'GX', 'VMAX', 'VSTAR', 'DI', 'DEL', 'THE'].includes(w))
  if (!words.length) return 0
  const read = normName(text).split(' ').filter((w) => w.length >= 3)
  const hits = words.filter((w) => read.some((r) => close(w, r))).length
  return hits / words.length
}
