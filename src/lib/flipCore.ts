// Per rivendere: i conti, senza database (provati in tests/flip.test.mts). I dati: lib/flip.ts
// Ogni cosa comprata per rivenderla, o venduta senza averla comprata apposta, è un record "x:flip:<id>".

export interface Flip {
  id: string
  name: string
  n: number // quante carte (un lotto venduto insieme ne ha più di una)
  paid?: number // pagata in tutto, spedizione compresa
  bought?: string // AAAA-MM-GG
  boughtTs?: number // quando l'hai segnata: decide se conta nei soldi da spendere
  got?: number
  sold?: string
  soldTs?: number
  spare?: boolean // viene da "Vendi le doppie": qui si vede soltanto
}
export interface FlipPrefs {
  goal?: number // carte da vendere nel mese
  start?: { eur: number; ts: number } // «ho questi soldi da spendere», scritto da te: da lì l'app fa i conti
}

export const GOAL = 20
export const MAX_STOCK = 3
/** Come si dividono gli incassi */
export const SPLIT = { cards: 0.5, savings: 0.3, me: 0.2 }

const r2 = (x: number) => Math.round(x * 100) / 100

export interface FlipView {
  stock: Flip[] // comprate e non ancora rivendute
  sold: Flip[] // vendute questo mese, le ultime per prime
  count: number // carte vendute questo mese
  income: number
  split: { cards: number; savings: number; me: number }
  left?: number // da spendere in carte (manca finché non scrivi quanto hai)
  gain?: number // guadagno del mese, solo dove sai quanto l'avevi pagata
}

/** Divide un incasso: i centesimi che avanzano vanno a te, così la somma torna sempre */
export function splitIncome(eur: number) {
  const cards = r2(eur * SPLIT.cards)
  const savings = r2(eur * SPLIT.savings)
  return { cards, savings, me: r2(eur - cards - savings) }
}

export function flipView(list: Flip[], prefs: FlipPrefs, month: string): FlipView {
  const stock = list.filter((f) => f.bought && !f.sold).sort((a, b) => a.bought!.localeCompare(b.bought!))
  const sold = list.filter((f) => f.sold?.startsWith(month)).sort((a, b) => b.sold!.localeCompare(a.sold!) || (b.soldTs ?? 0) - (a.soldTs ?? 0))
  const income = r2(sold.reduce((a, f) => a + (f.got ?? 0), 0))
  const known = sold.filter((f) => f.paid != null)
  const s = prefs.start
  const left = s
    ? r2(
        list.reduce(
          (a, f) => a + ((f.soldTs ?? 0) > s.ts ? splitIncome(f.got ?? 0).cards : 0) - ((f.boughtTs ?? 0) > s.ts ? (f.paid ?? 0) : 0),
          s.eur,
        ),
      )
    : undefined
  return {
    stock,
    sold,
    count: sold.reduce((a, f) => a + f.n, 0),
    income,
    split: splitIncome(income),
    left,
    gain: known.length ? r2(known.reduce((a, f) => a + (f.got ?? 0) - f.paid!, 0)) : undefined,
  }
}

/** «Eevee Skyridge 54, Eevee Aquapolis 75» pagate insieme: una riga per carta, il prezzo diviso al centesimo */
export function splitPurchase(names: string, paid: number): { name: string; paid: number }[] {
  const list = names.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)
  const cents = Math.round(paid * 100)
  const base = Math.floor(cents / (list.length || 1))
  const extra = cents - base * list.length
  return list.map((name, i) => ({ name, paid: (base + (i < extra ? 1 : 0)) / 100 }))
}

/** Un numero scritto a mano: «8,77», «8.77 €». undefined se non si capisce o è negativo */
export function readEuro(s: string): number | undefined {
  const t = s.replace(/[€\s]/g, '').replace(',', '.')
  return /^\d+(\.\d+)?$/.test(t) ? r2(Number(t)) : undefined
}

/** Il file che Claude legge per aggiornare le note */
export function flipCsv(list: Flip[]): string {
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const num = (n?: number) => (n == null ? '' : n.toFixed(2).replace('.', ','))
  const when = (f: Flip) => f.sold ?? f.bought ?? ''
  const rows = [...list]
    .sort((a, b) => when(a).localeCompare(when(b)))
    .map((f) => [f.id, esc(f.name), String(f.n), f.bought ?? '', num(f.paid), f.sold ?? '', num(f.got), f.spare ? 'doppia' : f.bought ? 'comprata' : 'mia'].join(';'))
  return '\uFEFF' + ['Id;Cosa;Carte;Comprata il;Pagata;Venduta il;Venduta a;Da dove', ...rows].join('\r\n')
}
