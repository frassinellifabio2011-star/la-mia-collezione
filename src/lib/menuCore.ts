// Menu di Valore e Mercato: quali voci stanno in alto («Le tue»). Conti puri (tests/menu.test.mts)

/** Aperture di una voce: mese, quante volte, e quante il mese prima */
export type Use = { m: string; n: number; p: number }
export interface MenuPref {
  pins: string[]
  auto: boolean // «Scegli tu per me»: si completano con quelle che apri di più
}
export const TOP = 4
export const MAX_PINS = 5

const prevMonth = (m: string) => {
  const [y, mm] = m.split('-').map(Number)
  return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}`
}

/** Porta il conto al mese di oggi */
export function useAt(u: Use | undefined, month: string): Use {
  if (!u) return { m: month, n: 0, p: 0 }
  if (u.m === month) return u
  return { m: month, n: 0, p: u.m === prevMonth(month) ? u.n : 0 }
}
export const addUse = (u: Use | undefined, month: string): Use => {
  const x = useAt(u, month)
  return { ...x, n: x.n + 1 }
}

/**
 * Le voci in alto, nell'ordine del menu (così non si scambiano di posto a ogni apertura): le fissate sempre,
 * poi le più aperte (il mese scorso conta metà). Serve averne aperta una almeno 2 volte per scalzare quelle di partenza.
 */
export function topItems(ids: string[], start: string[], uses: Record<string, Use>, pref: MenuPref, month: string): string[] {
  const pins = pref.pins.filter((p) => ids.includes(p)).slice(0, MAX_PINS)
  if (!pref.auto && pins.length) return ids.filter((i) => pins.includes(i))
  const score = (id: string) => {
    const u = useAt(uses[id], month)
    const s = u.n + u.p / 2
    return (s >= 2 ? s : 0) + (start.includes(id) ? 0.5 : 0)
  }
  const rest = ids
    .filter((i) => !pins.includes(i))
    .map((i) => ({ i, s: score(i) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.i)
  const top = new Set([...pins, ...rest.slice(0, Math.max(0, TOP - pins.length))])
  return ids.filter((i) => top.has(i))
}
