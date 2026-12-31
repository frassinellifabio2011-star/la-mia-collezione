// Cosa comprare: carte (Oracolo 2) e sigillati (Oracolo dei sigillati) in salita nei prossimi 3 mesi,
// dentro il budget che ti resta. Lo usano la pagina Occasioni e il piano del mese.
import { enPrice, langPrice, maybeNoIt } from './langPriceCore'
import { db, type CardRec } from '../db'
import { loadSetCards, usdRate } from './catalog'
import { nice } from './oracle2Card'
import { loadBuyList, splitId } from './oracle2Data'
import { buyCost } from './planCore'
import { catLabel, loadSealed, loadSealedOracle, sealedPrice, type SealedRow } from './sealed'
import { fitVariant, priceFor, mainLang } from './value'

export interface CardDeal {
  type: 'card'
  key: string
  apiId: string
  card: CardRec | { key: string; name: string; num: string; img?: string }
  name: string
  setName: string
  why: string
  p: number // 0-1
  eur: number
  approx: boolean
  target: number
}
export interface SealedDeal {
  type: 'sealed'
  key: string // "cm:<id>"
  row: SealedRow
  name: string
  setName: string
  why: string[]
  p: number // 0-1
  eur: number
  target: number
}
export type Deal = CardDeal | SealedDeal

export const conf = (p: number) => (p >= 0.75 ? ['alta', 'hi'] : p >= 0.6 ? ['media', 'md'] : ['bassa', 'lo'])

/** `worth`: tiene solo gli acquisti che passano la prova (il piano scarta quelli che non recuperano la spedizione) */
export async function cardDeals(left?: number, worth?: (eur: number, target: number) => boolean, max = 20): Promise<{ deals: CardDeal[]; loaded: boolean }> {
  const [list, rate] = await Promise.all([loadBuyList(), usdRate()])
  if (!list) return { deals: [], loaded: false }
  const keys = list.list.map((x) => `pokemon:${x[0]}`)
  const inDb = new Map((await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c).map((c) => [c.key, c]))
  const deals = list.list
    .map(([apiId, name, setName, image, p, usd, p13, why, cm]): CardDeal => {
      const key = `pokemon:${apiId}`
      const c = inDb.get(key)
      const own = c ? priceFor(c, fitVariant(c, 'normal')) : undefined
      const eur = own ?? langPrice(cm ? enPrice(cm, usd * rate, apiId) : enPrice(usd * rate, undefined, apiId, true), maybeNoIt(apiId) ? 'EN' : mainLang())
      return {
        type: 'card',
        key,
        apiId,
        card: c ?? { key, name, num: apiId.slice(apiId.lastIndexOf('-') + 1), img: image ? `${image}/low.webp` : undefined },
        name: c?.name ?? name,
        setName,
        why,
        p,
        eur,
        approx: !own && !cm,
        target: nice(eur * Math.exp(Math.max(p13, Math.log(1.03)))),
      }
    })
    .filter((d) => d.eur > 0 && (left == null || d.eur <= left) && (!worth || worth(d.eur, d.target)))
    .sort((a, b) => b.p - a.p)
    .slice(0, max)
  return { deals, loaded: true }
}

/** Sigillati consigliati dall'Oracolo (solo se la sua prova sul passato è andata bene) */
export async function sealedDeals(left?: number, worth?: (eur: number, target: number) => boolean, max = 20): Promise<{ deals: SealedDeal[]; ok: boolean; score?: number; weeks?: number }> {
  const [rows, o] = await Promise.all([loadSealed(), loadSealedOracle()])
  if (!rows || !o?.ok || !o.items) return { deals: [], ok: false, weeks: o?.weeks }
  const thr = o.thr ?? 101
  const up = Math.exp(o.q?.[1] ?? Math.log(1.05))
  const deals: SealedDeal[] = []
  for (const r of rows) {
    const it = r[8] ? o.items[String(r[8])] : undefined
    if (!it || it[0] < thr) continue
    if (r[2] === 'Coins' || /^empty\b/i.test(r[1])) continue // monete e scatole vuote: non sono sigillati da comprare
    const eur = sealedPrice(r)
    if (!eur || (left != null && eur > left)) continue
    const target = nice(eur * up)
    if (worth && !worth(eur, target)) continue
    deals.push({ type: 'sealed', key: `cm:${r[0]}`, row: r, name: r[1], setName: catLabel(r[2]), why: it[1], p: it[0] / 100, eur, target })
  }
  deals.sort((a, b) => b.p - a.p)
  return { deals: deals.slice(0, max), ok: true, score: o.score, weeks: o.weeks }
}

/** Il meglio delle due liste, dentro il budget: al massimo n acquisti, senza superare il budget (contando protezione e spedizione) */
export function pickBuys(all: Deal[], budget: number | undefined, n = 3): Deal[] {
  const out: Deal[] = []
  let left = budget ?? Infinity
  for (const d of [...all].sort((a, b) => b.p - a.p)) {
    if (out.length >= n) break
    const cost = buyCost(d.eur)
    if (cost > left) continue
    out.push(d)
    left -= cost
  }
  return out
}

/** Una carta consigliata che non è ancora sul telefono: scarichiamo il suo set */
export async function ensureCard(key: string, apiId: string): Promise<CardRec | undefined> {
  let c = await db.cards.get(key)
  if (!c) {
    const id = splitId(apiId)
    if (id) await loadSetCards(`pokemon:${id.set}`).catch(() => undefined)
    c = await db.cards.get(key)
  }
  return c
}
