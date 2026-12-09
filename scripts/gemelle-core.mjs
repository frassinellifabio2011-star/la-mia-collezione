// Parti pure di scripts/gemelle.mjs (le usano anche le prove automatiche, tests/gemelle.test.mts)

/** Due carte con lo stesso nome e questa somiglianza del disegno (o più) hanno lo stesso disegno.
 *  Misurato guardando le coppie: da 0,90 in su quasi sempre lo stesso (anche dorate, arcobaleno, promo);
 *  tra 0,87 e 0,90 metà e metà; sotto quasi sempre diverso. */
export const SAME_ART = 0.9

const clean = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

/** Il "testo per giocare" di una carta: due carte con lo stesso nome e la stessa firma valgono uguale in partita */
export function playSig(c) {
  const parts = [clean(c.name), clean(c.category)]
  if (c.category === 'Pokemon') {
    parts.push(String(c.hp ?? ''), clean(c.stage), (c.types ?? []).map(clean).join('/'), clean(c.evolveFrom))
    for (const a of c.abilities ?? []) parts.push(`A:${clean(a.name)}:${clean(a.effect)}`)
    for (const a of c.attacks ?? []) parts.push(`T:${clean(a.name)}:${(a.cost ?? []).map(clean).join('/')}:${clean(a.damage)}:${clean(a.effect)}`)
    parts.push((c.weaknesses ?? []).map((w) => `${clean(w.type)}${clean(w.value)}`).join('/'), (c.resistances ?? []).map((w) => `${clean(w.type)}${clean(w.value)}`).join('/'), String(c.retreat ?? ''))
  } else {
    parts.push(clean(c.trainerType), clean(c.energyType), clean(c.effect))
  }
  return parts.join('|')
}

/** Gruppi di elementi collegati (union-find): coppie → gruppi da 2 in su */
export function groupsOf(pairs) {
  const parent = new Map()
  const find = (x) => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)))
      x = parent.get(x)
    }
    return x
  }
  for (const [a, b] of pairs) {
    if (!parent.has(a)) parent.set(a, a)
    if (!parent.has(b)) parent.set(b, b)
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(ra, rb)
  }
  const out = new Map()
  for (const x of parent.keys()) {
    const r = find(x)
    if (!out.has(r)) out.set(r, [])
    out.get(r).push(x)
  }
  return [...out.values()].filter((g) => g.length > 1)
}

/** Prezzo più basso per giocare: la versione più economica tra normale e olo/reverse (trend di Cardmarket) */
export function cheapestEur(g) {
  if (!g) return null
  const xs = [g.trend, g['trend-holo']].filter((v) => typeof v === 'number' && v > 0)
  return xs.length ? Math.round(Math.min(...xs) * 100) / 100 : null
}
