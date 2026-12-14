// Il tuo allenatore (idea I1): trova le abitudini che ti costano (o ti fanno guadagnare) dai tuoi acquisti e vendite.
// Conti puri, provati in tests/coach.test.mts. Dice qualcosa solo quando i casi sono abbastanza.
import { WHERE_LABEL, type Where } from './purchasesCore.ts'

export interface CoachBuy {
  k: string
  name: string
  w: Where
  p: number // pagato in tutto
  n: number
  m?: number // mercato per copia quel giorno
  rise?: number // quanto era salita nelle 4 settimane prima (0,2 = +20%)
  now?: number // prezzo per copia oggi
}
export interface CoachSale {
  k: string
  name: string
  got: number // incassato (netto)
  ref?: number // mercato del pezzo il giorno della vendita
  now?: number // mercato oggi
}
export interface Habit {
  id: 'luogo' | 'salita' | 'svendi' | 'presto' | 'buonluogo' | 'vendibene'
  good: boolean
  title: string
  text: string
  fix: string
  money: number // quanto ti è costata (o fatto guadagnare), in €
  w?: Where
}
export interface Coach {
  ready: boolean
  progress: number // 0-1, finché non è pronto
  buys: number
  sales: number
  habits: Habit[]
  advice?: string
}

export const MIN_BUYS = 10
export const MIN_SALES = 3
const pct = (x: number) => `${x > 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))}%`
const r0 = (x: number) => Math.round(x)

export function coach(buys: CoachBuy[], sales: CoachSale[]): Coach {
  const withM = buys.filter((b) => b.m && b.m > 0 && b.p > 0 && b.n > 0)
  const withRef = sales.filter((s) => s.ref && s.ref > 0)
  const ready = withM.length >= MIN_BUYS || withRef.length >= MIN_SALES
  const progress = Math.min(1, Math.max(withM.length / MIN_BUYS, withRef.length / MIN_SALES))
  const habits: Habit[] = []
  if (!ready) return { ready, progress, buys: withM.length, sales: withRef.length, habits }

  // 1. dove compri: almeno 3 acquisti in un posto
  const by = new Map<Where, { n: number; paid: number; market: number }>()
  for (const b of withM) {
    const g = by.get(b.w) ?? { n: 0, paid: 0, market: 0 }
    g.n++
    g.paid += b.p
    g.market += b.m! * b.n
    by.set(b.w, g)
  }
  const places = [...by.entries()].filter(([, g]) => g.n >= 3).map(([w, g]) => ({ w, n: g.n, pct: g.paid / g.market - 1, extra: g.paid - g.market }))
  const best = [...places].sort((a, b) => a.pct - b.pct)[0]
  for (const p of places) {
    if (p.pct >= 0.08) {
      const where = WHERE_LABEL[p.w].toLowerCase()
      habits.push({
        id: 'luogo',
        good: false,
        w: p.w,
        title: p.w === 'fiera' ? 'Alle fiere paghi troppo' : `Quando compri da ${where} paghi troppo`,
        text: `${p.n} acquisti, in media ${pct(p.pct)} sopra il mercato.${best && best.w !== p.w ? ` Da ${WHERE_LABEL[best.w].toLowerCase()} paghi ${pct(best.pct)}.` : ''}`,
        fix: p.w === 'fiera' ? 'prima di trattare, guarda il prezzo massimo in «Quanto offrire».' : 'confronta sempre con il prezzo di mercato prima di comprare.',
        money: r0(p.extra),
      })
    } else if (p.pct <= -0.03) {
      habits.push({ id: 'buonluogo', good: true, w: p.w, title: `${WHERE_LABEL[p.w]}: compri bene`, text: `${p.n} acquisti, in media ${pct(p.pct)} rispetto al mercato.`, fix: 'continua così.', money: r0(-p.extra) })
    }
  }

  // 2. compri dopo che è già salita: almeno 3 casi, e la maggior parte poi è scesa
  const after = buys.filter((b) => b.rise != null && b.rise >= 0.15 && b.now != null && b.n > 0)
  const lost = after.filter((b) => b.now! * b.n < b.p)
  if (after.length >= 3 && lost.length / after.length >= 0.6) {
    habits.push({
      id: 'salita',
      good: false,
      title: 'Compri quando è già salita',
      text: `${after.length} volte hai comprato una carta salita più del 15% nel mese prima: oggi ${lost.length} su ${after.length} valgono meno di quanto le hai pagate.`,
      fix: 'se una carta è appena salita, aspetta 3-4 settimane.',
      money: r0(lost.reduce((a, b) => a + (b.p - b.now! * b.n), 0)),
    })
  }

  // 3. vendite: sotto il mercato del giorno, o troppo presto
  if (withRef.length >= MIN_SALES) {
    const got = withRef.reduce((a, s) => a + s.got, 0)
    const ref = withRef.reduce((a, s) => a + s.ref!, 0)
    const d = got / ref - 1
    if (d <= -0.08)
      habits.push({ id: 'svendi', good: false, title: 'Vendi sotto il mercato', text: `Le tue ${withRef.length} vendite: in media ${pct(d)} rispetto al mercato del giorno, già tolte le commissioni.`, fix: 'parti dal prezzo che ti dice «Vendi» e scendi poco alla volta.', money: r0(ref - got) })
    else if (d >= 0.02) habits.push({ id: 'vendibene', good: true, title: 'Vendi bene', text: `Le tue ${withRef.length} vendite: in media ${pct(d)} sopra il mercato del giorno.`, fix: 'continua così.', money: r0(got - ref) })
    const early = withRef.filter((s) => s.now != null && s.now >= s.ref! * 1.2)
    if (early.length >= 3 && early.length / withRef.length >= 0.5)
      habits.push({
        id: 'presto',
        good: false,
        title: 'Vendi troppo presto',
        text: `${early.length} carte che hai venduto oggi valgono almeno il 20% in più di quando le hai vendute.`,
        fix: 'prima di vendere guarda l’Oracolo: se dice che sale, aspetta.',
        money: r0(early.reduce((a, s) => a + (s.now! - s.ref!), 0)),
      })
  }

  habits.sort((a, b) => Number(a.good) - Number(b.good) || b.money - a.money)
  const top = habits.find((h) => !h.good && h.money > 0)
  const advice = top
    ? top.id === 'luogo'
      ? top.w === 'fiera'
        ? 'Alla prossima fiera prepara la lista prima e non superare i prezzi che ti dà l’app.'
        : `Prima di comprare da ${WHERE_LABEL[top.w!].toLowerCase()}, confronta con il prezzo di mercato.`
      : top.id === 'salita'
        ? 'Questo mese non comprare carte appena salite: aspetta che si calmino.'
        : top.id === 'svendi'
          ? 'Alla prossima vendita, parti più alto: hai margine.'
          : 'Prima di vendere, controlla cosa dice l’Oracolo.'
    : undefined
  return { ready, progress, buys: withM.length, sales: withRef.length, habits, advice }
}

/** L'avviso mentre segni un acquisto: solo se l'abitudine c'è davvero (e una sola) */
export function coachWarning(c: Coach | undefined, x: { w: Where; paid: number; market?: number; rise?: number }): string | undefined {
  if (!c?.ready) return undefined
  const salita = c.habits.find((h) => h.id === 'salita')
  if (salita && x.rise != null && x.rise >= 0.15) return `È salita del ${Math.round(x.rise * 100)}% nell’ultimo mese. ${salita.text.replace(/^\d+ volte hai comprato/, 'Le volte che hai comprato')}`
  const luogo = c.habits.find((h) => h.id === 'luogo' && h.w === x.w)
  if (luogo && x.market && x.paid > x.market * 1.1) return `${luogo.title}: ${luogo.text}`
  return undefined
}
