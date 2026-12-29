// Piano del mese: i conti dei soldi, senza database (provati in tests/plan.test.mts). I dati: lib/plan.ts

/** Comprare su Vinted: protezione acquisti (5% + 0,70 €) e spedizione più economica. È una stima: il totale vero lo scrivi tu */
export const BUY_COSTS = { pct: 0.05, fixed: 0.7, ship: 2.59 }

const r2 = (x: number) => Math.round(x * 100) / 100

/** Quanto paghi in tutto per un pezzo che costa `eur` */
export const buyCost = (eur: number) => r2(eur * (1 + BUY_COSTS.pct) + BUY_COSTS.fixed + BUY_COSTS.ship)

/** Il prezzo più alto che, con protezione e spedizione, sta nel budget */
export const maxPrice = (budget: number) => Math.max(0, Math.floor(((budget - BUY_COSTS.fixed - BUY_COSTS.ship) / (1 + BUY_COSTS.pct)) * 100 + 1e-6) / 100)

/** Rivendendola al prezzo previsto, tolta la busta (su Vinted chi vende non paga commissioni), recuperi quello che hai speso? */
export const worthIt = (eur: number, target: number) => r2(target - PACK) > buyCost(eur)
const PACK = 0.3

export interface PlanMoney {
  income: number // ancora da incassare
  spend: number // ancora da spendere, tutto compreso
  total: number // già speso nel mese + ancora da spendere: si confronta con il budget
}

/**
 * I soldi del piano. Le cose fatte non si contano più tra quelle da fare:
 * gli acquisti fatti sono già dentro `spentMonth`, contarli di nuovo gonfiava il budget usato.
 */
export function planMoney(sell: { net: number; done: boolean }[], buy: { eur: number; done: boolean }[], spentMonth: number): PlanMoney {
  const income = r2(sell.filter((x) => !x.done).reduce((a, x) => a + x.net, 0))
  const spend = r2(buy.filter((x) => !x.done).reduce((a, x) => a + buyCost(x.eur), 0))
  return { income, spend, total: r2(spentMonth + spend) }
}
