// «Le tue regole» sul telefono: record sincronizzati "x:rule:<id>", elenco dei nomi e storico per la prova sull'ultimo anno.
import { enPrice, langPrice, maybeNoIt } from './langPriceCore'
import { db, type CardRec } from '../db'
import { load } from './cardmarket'
import { usdRate } from './catalog'
import { readMyDoc, saveMyDoc } from './cloud'
import { rowFields, stablePrice } from './cmCore'
import { expansion, expansionOf, pairsOf } from './cardmarket'
import { deleteExtra, listExtras, putExtra } from './extras'
import { numKey } from './oracle2'
import { loadSets2, rawSet2, splitId } from './oracle2Data'
import { nameHit, trial, type Rule, type Series, type Trial } from './rulesCore'
import { fitVariant, marketPrice, mainLang } from './value'

const PREFIX = 'x:rule:'
export const listRules = async (): Promise<Rule[]> =>
  (await listExtras<Rule>(PREFIX))
    .map((x) => x.v)
    .filter((r) => r?.id)
    .sort((a, b) => a.id.localeCompare(b.id))
export async function saveRule(r: Rule) {
  const rule: Rule = { ...r, id: r.id || Date.now().toString(36), at: Date.now() }
  await putExtra(PREFIX + rule.id, rule)
  void pushRules().catch(() => undefined)
  return rule
}
export async function removeRule(id: string) {
  await deleteExtra(PREFIX + id)
  void pushRules().catch(() => undefined)
}

/** Le regole nel documento di questo telefono: le legge il controllo della notte */
export async function pushRules() {
  await saveMyDoc({ rules: JSON.stringify(await listRules()) })
}
/** Regole spente con il pulsante su Telegram: le spegniamo anche qui */
export async function pullRuleOff() {
  const off = ((await readMyDoc())?.ruleOff ?? {}) as Record<string, number>
  for (const r of await listRules()) if (r.on && (off[r.id] ?? 0) > r.at) await putExtra(PREFIX + r.id, { ...r, on: false, at: off[r.id] })
}

/** Tutte le carte Pokémon per nome (in inglese, come nel catalogo): { "Umbreon VMAX": ["swsh7-215", …] } */
const names = () => load<{ n: Record<string, string[]>; s?: Record<string, string> }>('../abbina/nomi.json', (j) => j as never)
export const cardNames = async () => (await names())?.n

/** Le carte che la regola guarda: id TCGdex, nome e copie */
export async function ruleCards(r: Rule): Promise<{ id: string; name: string }[]> {
  if (r.who === 'sealed') return []
  if (r.who === 'name') {
    return Object.entries((await cardNames()) ?? {})
      .filter(([n]) => nameHit(r.v ?? '', n))
      .flatMap(([name, ids]) => ids.map((id) => ({ id, name })))
  }
  let cards: CardRec[]
  if (r.who === 'set') cards = await db.cards.where('setKey').equals(r.v ?? '').toArray()
  else if (r.who === 'wish') cards = (await db.cards.bulkGet((await db.wishlist.toArray()).map((w) => w.cardKey))).filter((c): c is CardRec => !!c)
  else {
    const own = (await db.owned.toArray()).filter((o) => o.total >= (r.dup ? 2 : 1))
    cards = (await db.cards.bulkGet(own.map((o) => o.cardKey))).filter((c): c is CardRec => !!c)
  }
  return cards.filter((c) => c.game === 'pokemon' && !c.apiId.startsWith('jp-')).map((c) => ({ id: c.apiId, name: c.name }))
}

/** Prezzo di oggi in euro: dalla carta sul telefono o dal listino di stanotte */
export async function eurNow(id: string, own: CardRec | undefined, us?: number): Promise<number | undefined> {
  const p = own && marketPrice(own, fitVariant(own, 'normal'))
  if (p) return p
  const cm = (await pairsOf(id.slice(0, id.lastIndexOf('-'))))?.[id]
  const e = cm ? await expansionOf(cm) : undefined
  const row = e ? (await expansion(e))?.find((x) => x[0] === cm) : undefined
  const eur = row && stablePrice(rowFields(row)).price
  return eur && langPrice(enPrice(eur, us, id), maybeNoIt(id) ? 'EN' : mainLang())
}

/** La prova sull'ultimo anno. Lo storico è quello settimanale americano, riportato al prezzo europeo di oggi */
export async function tryRule(r: Rule, onStep?: (done: number, tot: number) => void): Promise<(Trial & { weeks: string[] }) | undefined> {
  const cards = await ruleCards(r)
  const sets = [...new Set(cards.map((c) => splitId(c.id)?.set).filter((s): s is string => !!s))]
  for (let i = 0; i < sets.length; i += 8) {
    onStep?.(i, sets.length)
    await loadSets2(sets.slice(i, i + 8)).catch(() => undefined)
  }
  const rate = await usdRate()
  const own = new Map((await db.cards.bulkGet(cards.map((c) => `pokemon:${c.id}`))).filter((c): c is CardRec => !!c).map((c) => [c.apiId, c]))
  const setName = new Map((await db.sets.bulkGet(sets.map((s) => `pokemon:${s}`))).filter((s) => !!s).map((s) => [s!.key.slice(8), s!.name]))
  const catalogue = (await names().catch(() => undefined))?.s
  let weeks: string[] = []
  const series: Series[] = []
  for (const c of cards) {
    const at = splitId(c.id)!
    const h = rawSet2(at.set)
    const key = h && Object.keys(h.c).find((k) => numKey(k) === at.num)
    if (!h || !key) continue
    const usd = h.c[key]
    const last = usd.findLast((v) => !!v)
    if (!last) continue
    const eur = (await eurNow(c.id, own.get(c.id), last * rate).catch(() => undefined)) ?? langPrice(enPrice(last * rate, undefined, c.id, true), maybeNoIt(c.id) ? 'EN' : mainLang())
    // set con meno settimane: allineati alla fine
    if (h.d.length > weeks.length) weeks = h.d
    const k = eur / last
    series.push({ k: `pokemon:${c.id}`, name: own.get(c.id)?.name ?? c.name, sub: [at.num, setName.get(at.set) ?? catalogue?.[c.id.slice(0, c.id.lastIndexOf('-'))]].filter(Boolean).join(' · '), p: usd.map((v) => (v ? Math.round(v * k * 100) / 100 : null)) })
  }
  if (!series.length) return undefined
  // tutte lunghe uguali, così la settimana ha lo stesso numero per ogni carta
  const n = weeks.length
  for (const s of series) while (s.p.length < n) s.p.unshift(null)
  return { ...trial(r, series), weeks }
}
