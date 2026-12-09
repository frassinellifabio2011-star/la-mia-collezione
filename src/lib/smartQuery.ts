// Ricerca "come parli": dalle parole scritte tira fuori dei filtri (reverse, holo, sotto 5 €, mie, mi mancano,
// doppie, illustratore …) e lascia il resto come nome da cercare. Suggerisce anche come finire la parola.
// Niente import da Dexie: si prova da solo (tests/smartQuery.test.mts).
import { norm } from './fuzzy.ts'

export type SmartFilter =
  | { kind: 'variant'; v: 'reverse' | 'holo' | 'normal' }
  | { kind: 'max'; eur: number }
  | { kind: 'min'; eur: number }
  | { kind: 'mine' }
  | { kind: 'missing' }
  | { kind: 'dupes' }
  | { kind: 'artist'; name: string }

export interface SmartPart {
  f: SmartFilter
  from: number // primo pezzo di testo usato (indice nelle parole)
  to: number // escluso
  label: string
}

export interface SmartQuery {
  words: string[] // le parole come le hai scritte
  name: string // quello che resta da cercare per nome
  parts: SmartPart[]
}

const num = (w: string | undefined) => {
  if (!w) return undefined
  const m = /^[<>]?€?(\d+(?:[.,]\d+)?)€?$/.exec(w.trim())
  return m ? Number(m[1].replace(',', '.')) : undefined
}
const eur = (n: number) => `${n.toLocaleString('it-IT', { maximumFractionDigits: 2 })} €`

// parole che introducono un prezzo massimo o minimo (anche in due parole: "meno di", "più di")
const MAX1 = new Set(['sotto', 'max', 'massimo', 'entro', 'fino'])
const MIN1 = new Set(['sopra', 'oltre', 'min', 'minimo', 'almeno'])
const FILLER = new Set(['i', 'a', 'ai', 'agli', 'gli', 'di', 'euro', 'eur', '€'])

export function parseSmart(text: string): SmartQuery {
  const words = text.split(/\s+/).filter(Boolean)
  const low = words.map((w) => norm(w).replace(/\//g, '') || w.toLowerCase())
  const parts: SmartPart[] = []
  const used = new Set<number>()
  const add = (f: SmartFilter, from: number, to: number, label: string) => {
    // un solo filtro per tipo (l'ultimo scritto vince)
    const same = parts.findIndex((p) => p.f.kind === f.kind)
    if (same >= 0) {
      for (let k = parts[same].from; k < parts[same].to; k++) used.delete(k)
      parts.splice(same, 1)
    }
    parts.push({ f, from, to, label })
    for (let k = from; k < to; k++) used.add(k)
  }
  // dopo una parola-prezzo: salta "i", "di", "a" e prende il numero (e un "euro" dopo)
  const priceAfter = (i: number): { n: number; end: number } | undefined => {
    let j = i
    while (j < words.length && FILLER.has(low[j]) && num(words[j]) == null) j++
    const n = num(words[j])
    if (n == null) return undefined
    let end = j + 1
    if (end < words.length && (low[end] === 'euro' || low[end] === 'eur' || words[end] === '€')) end++
    return { n, end }
  }
  for (let i = 0; i < words.length; i++) {
    const w = low[i]
    const raw = words[i]
    const next = low[i + 1]
    // prezzi scritti con il simbolo: "<5", ">20"
    if (/^<\d/.test(raw) || /^>\d/.test(raw)) {
      const n = num(raw)!
      add(raw[0] === '<' ? { kind: 'max', eur: n } : { kind: 'min', eur: n }, i, i + 1, `${raw[0] === '<' ? 'sotto' : 'sopra'} ${eur(n)}`)
      continue
    }
    if (MAX1.has(w) || (w === 'meno' && next === 'di') || (w === 'fino' && next === 'a')) {
      const p = priceAfter(i + 1)
      if (p) {
        add({ kind: 'max', eur: p.n }, i, p.end, `sotto ${eur(p.n)}`)
        i = p.end - 1
        continue
      }
    }
    if (MIN1.has(w) || ((w === 'piu' || w === 'più') && next === 'di')) {
      const p = priceAfter(i + 1)
      if (p) {
        add({ kind: 'min', eur: p.n }, i, p.end, `sopra ${eur(p.n)}`)
        i = p.end - 1
        continue
      }
    }
    if (w === 'rev' || w === 'reverse') {
      // "reverse holo" è sempre reverse
      const end = next === 'holo' ? i + 2 : i + 1
      add({ kind: 'variant', v: 'reverse' }, i, end, 'reverse')
      i = end - 1
      continue
    }
    if (w === 'holo' || w === 'olo' || w === 'olografica' || w === 'olografiche') {
      add({ kind: 'variant', v: 'holo' }, i, i + 1, 'holo')
      continue
    }
    if (w === 'mie' || w === 'mia' || w === 'miei' || w === 'mio' || w === 'possiedo') {
      add({ kind: 'mine' }, i, i + 1, 'le mie')
      continue
    }
    if (w === 'mancano' || w === 'mancanti' || w === 'manca' || (w === 'mi' && (next === 'mancano' || next === 'manca'))) {
      const end = w === 'mi' ? i + 2 : i + 1
      add({ kind: 'missing' }, i, end, 'mi mancano')
      i = end - 1
      continue
    }
    if (w === 'doppie' || w === 'doppioni' || w === 'doppia') {
      add({ kind: 'dupes' }, i, i + 1, 'doppie')
      continue
    }
    if ((w === 'illustratore' || w === 'illustratrice' || w === 'ill' || w === 'artista') && i + 1 < words.length) {
      // il nome dell'illustratore è tutto quello che segue
      const name = words.slice(i + 1).join(' ')
      add({ kind: 'artist', name }, i, words.length, `illustratore ${name}`)
      break
    }
  }
  const name = words.filter((_, k) => !used.has(k)).join(' ')
  return { words, name, parts }
}

/** Il testo senza un filtro (per la × sul chip) */
export function withoutPart(q: SmartQuery, part: SmartPart): string {
  return q.words.filter((_, k) => k < part.from || k >= part.to).join(' ')
}

export interface NameStat {
  name: string
  n: number // quante carte con questo nome nel catalogo sul telefono
  mine: number // quante ne hai
}

export interface Suggestion {
  text: string // parola completa da mettere al posto di quella che stai scrivendo
  head: number // quante lettere hai già scritto (in grassetto)
  kind: 'name' | 'artist'
  n?: number
  mine?: number
}

/** Come finire l'ultima parola: nomi di carte (prima quelli che hai) e illustratori */
export function suggest(text: string, names: NameStat[], artists: string[] = [], max = 4): Suggestion[] {
  const words = text.split(/\s+/)
  const last = words[words.length - 1] ?? ''
  const before = words.slice(0, -1).join(' ')
  // nome dell'illustratore dopo "illustratore …"
  const ill = /(?:^|\s)(?:illustratore|illustratrice|ill|artista)\s+(.+)$/i.exec(text)
  if (ill) {
    const q = norm(ill[1])
    if (q.length < 2) return []
    return artists
      .filter((a) => norm(a).split(' ').some((w) => w.startsWith(q.split(' ').pop()!)) && norm(a).includes(q))
      .slice(0, max)
      .map((a) => ({ text: a, head: 0, kind: 'artist' as const }))
  }
  const q = norm(last)
  const prevN = norm(before)
  // una lettera sola basta solo per finire un nome di più parole ("mew e" → "Mew ex")
  if (!q || /^\d/.test(q) || (q.length < 2 && !prevN)) return []
  // la parola fa già parte di un filtro? niente suggerimenti
  if (parseSmart(last).parts.length) return []
  const prev = norm(before)
  const out: Suggestion[] = []
  for (const s of names) {
    const n = norm(s.name)
    // il nome intero comincia con quello che hai scritto (anche su più parole: "mew e" → "Mew ex")
    const full = prev ? `${prev} ${q}` : q
    if (n === q || n === full) continue
    if (n.startsWith(full) && prev && norm(s.name).split(' ').length > 1) out.push({ text: s.name, head: 0, kind: 'name', n: s.n, mine: s.mine })
    else if (q.length >= 2 && n.startsWith(q)) out.push({ text: s.name, head: last.length, kind: 'name', n: s.n, mine: s.mine })
  }
  out.sort((a, b) => (b.mine ?? 0) - (a.mine ?? 0) || (b.n ?? 0) - (a.n ?? 0) || a.text.length - b.text.length)
  // stesso nome scritto in modi diversi: uno solo
  const seen = new Set<string>()
  const uniq = out.filter((s) => (seen.has(norm(s.text)) ? false : (seen.add(norm(s.text)), true)))
  const res = uniq.slice(0, max)
  if (res.length < max && artists.length && q.length >= 3) {
    for (const a of artists) {
      if (res.length >= max) break
      if (norm(a).split(' ').some((w) => w.startsWith(q))) res.push({ text: a, head: 0, kind: 'artist' })
    }
  }
  return res
}

/** Il testo dopo aver scelto un suggerimento */
export function applySuggestion(text: string, s: Suggestion): string {
  if (s.kind === 'artist') {
    const ill = /^(.*?)(?:^|\s)(?:illustratore|illustratrice|ill|artista)\s+.+$/i.exec(text)
    const head = ill ? ill[1].trim() : text.split(/\s+/).slice(0, -1).join(' ')
    return `${head ? head + ' ' : ''}illustratore ${s.text}`
  }
  const words = text.split(/\s+/)
  const nameWords = norm(s.text).split(' ').length
  // se il suggerimento completa più parole ("mew e" → "Mew ex"), sostituisce anche quelle
  const take = s.head === 0 ? Math.min(nameWords, words.length) : 1
  return [...words.slice(0, words.length - take), s.text].join(' ') + ' '
}

/** Il filtro vale per questa carta? (prezzi in €, quantità possedute per versione) */
export function passes(
  parts: SmartPart[],
  card: { prices?: Partial<Record<string, number>>; manualPrice?: number },
  owned?: { total: number; qty: Partial<Record<string, number>> },
  priceOf?: (variant: string) => number | undefined,
): boolean {
  const variant = (parts.find((p) => p.f.kind === 'variant')?.f as { v: string } | undefined)?.v
  for (const { f } of parts) {
    if (f.kind === 'mine' && !(owned && owned.total > 0)) return false
    if (f.kind === 'missing' && owned && owned.total > 0) return false
    if (f.kind === 'dupes' && !(owned && owned.total > 1)) return false
    if (f.kind === 'variant') {
      // tra le tue: quelle che hai in quella versione; nel catalogo: quelle che esistono in quella versione
      if (owned && owned.total > 0 && parts.some((p) => p.f.kind === 'mine' || p.f.kind === 'dupes')) {
        if (!((owned.qty[f.v] ?? 0) > 0)) return false
      } else if (card.prices && Object.keys(card.prices).length && card.prices[f.v] == null) return false
    }
    if (f.kind === 'max' || f.kind === 'min') {
      const p = priceOf ? priceOf(variant ?? 'normal') : (card.manualPrice ?? card.prices?.[variant ?? 'normal'] ?? card.prices?.normal)
      if (p == null) return false
      if (f.kind === 'max' && p > f.eur) return false
      if (f.kind === 'min' && p < f.eur) return false
    }
  }
  return true
}
