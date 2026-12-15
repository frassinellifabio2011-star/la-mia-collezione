// «Le tue regole»: avvisi composti da te. Calcolo puro (tests/rules.test.mts), lo stesso nell'app
// (prova sull'ultimo anno) e nel controllo della notte (scripts/daily-prices.mjs). Niente import.

export type Who = 'name' | 'mine' | 'wish' | 'set' | 'sealed'
export type Days = 7 | 30 | 90
export interface Rule {
  id: string
  on: boolean
  at: number // ultima modifica: una regola spenta da Telegram resta spenta finché non la ritocchi
  who: Who
  v?: string // nome cercato ("Umbreon") o chiave del set
  label?: string // nome del set
  move?: { d: 'down' | 'up'; pct: number; days: Days }
  price?: { d: 'under' | 'over'; v: number }
  oracle?: 'compra' | 'aspetta'
  dup?: boolean // solo se ne hai almeno due copie
  via: 'tg' | 'push'
  every: 7 | 30 // per la stessa carta, al massimo un avviso ogni tot giorni
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
/** Il nome della carta contiene tutte le parole cercate ("umbreon" → "Umbreon VMAX", non "Umbreonite") */
export function nameHit(query: string, name: string) {
  const q = norm(query).split(' ').filter(Boolean)
  const n = norm(name).split(' ')
  return q.length > 0 && q.every((w) => n.includes(w))
}

const money = (n: number) => `${n.toLocaleString('it-IT', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`
export const DAYS_LABEL: Record<Days, string> = { 7: 'una settimana', 30: 'un mese', 90: 'tre mesi' }
export const whoText = (r: Pick<Rule, 'who' | 'v' | 'label'>) =>
  r.who === 'name' ? `una carta di ${r.v || '…'}` : r.who === 'set' ? `una carta di ${r.label || '…'}` : r.who === 'mine' ? 'una carta che ho' : r.who === 'wish' ? 'un mio desiderio' : 'un sigillato che seguo'

/** La regola scritta a parole, divisa in pezzi: k = cosa si può cambiare */
export function ruleParts(r: Rule): { t: string; k?: 'who' | 'move' | 'days' | 'price' | 'oracle' | 'dup' }[] {
  const out: ReturnType<typeof ruleParts> = [{ t: 'Se' }, { t: whoText(r), k: 'who' }]
  const and = () => out.length > 2 && out.push({ t: 'e' })
  if (r.move) out.push({ t: `${r.move.d === 'down' ? 'scende' : 'sale'} del ${r.move.pct}%`, k: 'move' }, { t: 'in' }, { t: DAYS_LABEL[r.move.days], k: 'days' })
  if (r.price) {
    and()
    out.push({ t: r.move ? 'costa' : 'arriva a' }, { t: `${r.price.d === 'under' ? 'meno' : 'più'} di ${money(r.price.v)}`, k: 'price' })
  }
  if (r.oracle) {
    and()
    out.push({ t: 'l’Oracolo dice' }, { t: r.oracle, k: 'oracle' })
  }
  if (r.dup) {
    and()
    out.push({ t: 'ne ho', k: undefined }, { t: 'almeno due copie', k: 'dup' })
  }
  return out
}
export const ruleText = (r: Rule) => ruleParts(r).map((p) => p.t).join(' ')

/** Cosa manca perché la regola funzioni (niente = va bene) */
export function ruleProblem(r: Rule): string | undefined {
  if (r.who === 'name' && norm(r.v ?? '').length < 2) return 'Scrivi il nome di un Pokémon o di una carta.'
  if (r.who === 'set' && !r.v) return 'Scegli un set.'
  if (r.who === 'sealed' && !r.price) return 'Per i sigillati serve un prezzo.'
  if (!r.move && !r.price && !r.oracle) return 'Aggiungi almeno una condizione: prezzo, variazione o Oracolo.'
  if (r.price && !(r.price.v > 0)) return 'Scrivi un prezzo più alto di zero.'
  if (r.move && !(r.move.pct >= 5)) return 'La variazione deve essere almeno del 5%.'
  return undefined
}

export interface Now {
  p: number // prezzo di oggi
  old?: number // prezzo di 7/30/90 giorni fa (serve solo se la regola guarda la variazione)
  verdict?: string // Oracolo
  n?: number // copie che hai
}
/** La regola è vera adesso per questa carta? */
export function matches(r: Rule, x: Now): boolean {
  if (!(x.p > 0)) return false
  if (r.price && (r.price.d === 'under' ? x.p > r.price.v : x.p < r.price.v)) return false
  if (r.move) {
    if (!(x.old! > 0)) return false
    const ch = x.p / x.old! - 1
    if (r.move.d === 'down' ? ch > -r.move.pct / 100 : ch < r.move.pct / 100) return false
    // pochi centesimi di differenza non sono una notizia
    if (Math.abs(x.p - x.old!) < 0.5) return false
  }
  if (r.oracle && x.verdict !== r.oracle) return false
  if (r.dup && (x.n ?? 0) < 2) return false
  return true
}
/** Si avvisa quando la regola diventa vera, non ogni notte in cui lo resta. Appena creata: un calo in corso è una notizia,
 *  un prezzo che era già sotto la soglia no */
export const onlyNew = (r: Rule) => !r.move

export interface Series {
  k: string
  name: string
  sub: string
  p: (number | null)[] // prezzo in euro, uno a settimana
}
export interface Hit {
  k: string
  name: string
  sub: string
  i: number // settimana
  from: number
  to?: number // prezzo 13 settimane dopo (se è già passato abbastanza tempo)
}
export interface Trial {
  hits: Hit[] // dal più recente
  cards: number
  done: number // avvisi con già tre mesi alle spalle
  up: number // di questi, quante volte la carta è poi salita
}
const LATER = 13

/** Quante volte sarebbe scattata nell'ultimo anno, e com'è andata tre mesi dopo. L'Oracolo non entra: i suoi consigli passati non li abbiamo */
export function trial(r: Rule, series: Series[], weeks = 52): Trial {
  const back = r.move ? { 7: 1, 30: 4, 90: 13 }[r.move.days] : 0
  const gap = r.every === 30 ? 4 : 1
  const rule: Rule = { ...r, oracle: undefined, dup: undefined }
  const hits: Hit[] = []
  for (const s of series) {
    const n = s.p.length
    let last = -99
    let prev = true // la prima settimana non conta come novità
    for (let i = Math.max(0, n - weeks - 1); i < n; i++) {
      const p = s.p[i]
      if (!p) continue
      const ok = matches(rule, { p, old: back ? (s.p[i - back] ?? undefined) : undefined })
      const fire = ok && i > n - weeks - 1 && i - last >= gap && !prev
      prev = ok
      if (!fire) continue
      last = i
      hits.push({ k: s.k, name: s.name, sub: s.sub, i, from: p, to: s.p[i + LATER] ?? undefined })
    }
  }
  hits.sort((a, b) => b.i - a.i || b.from - a.from)
  const done = hits.filter((h) => h.to != null)
  return { hits, cards: series.length, done: done.length, up: done.filter((h) => h.to! > h.from).length }
}

/** "Una ogni due mesi circa", e se disturba troppo lo dice */
export function pace(n: number): { text: string; much: boolean } {
  if (!n) return { text: 'Non ti avrebbe mai avvisato: prova ad allargarla.', much: false }
  if (n > 104) return { text: `Circa ${Math.round(n / 52)} a settimana: sono tanti avvisi, prova a stringerla.`, much: true }
  if (n >= 40) return { text: 'Circa una a settimana.', much: false }
  if (n >= 10) return { text: 'Circa una al mese.', much: false }
  if (n >= 5) return { text: 'Circa una ogni due mesi.', much: false }
  return { text: 'Poche volte: solo quando conta.', much: false }
}

export const EXAMPLES: { title: string; sub: string; rule: Omit<Rule, 'id' | 'at' | 'on' | 'via'> }[] = [
  { title: 'Un desiderio in offerta', sub: 'cala del 20% in un mese', rule: { who: 'wish', move: { d: 'down', pct: 20, days: 30 }, every: 7 } },
  { title: 'L’Oracolo cambia idea', sub: 'dice «compra» su un tuo desiderio', rule: { who: 'wish', oracle: 'compra', every: 30 } },
  { title: 'Le doppie che salgono', sub: 'una carta che hai doppia sale del 30%', rule: { who: 'mine', move: { d: 'up', pct: 30, days: 30 }, dup: true, every: 30 } },
]
