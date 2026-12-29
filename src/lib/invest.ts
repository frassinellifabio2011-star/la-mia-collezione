// Investimenti: i dati (carte e sigillati segnati come investimento, budget, vendite). I calcoli: investCore.ts
import { isWestKey } from './langPriceCore'
import { mainLang, restate } from './value'
import { db, type CardRec, type InvInfo, type Variant } from '../db'
import { changePrint, changeQty, deleteLot, saveLot } from './catalog'
import type { Copy } from './copies'
import { deleteExtra, getExtra, listExtras, putExtra } from './extras'
import { holdingOfCard, holdingOfSealed, today, type Holding, type Sale } from './investCore'
import type { PastSale, Platform } from './sell'
import { deleteUnique } from './uniques'

export * from './investCore'

const r2 = (x: number) => Math.round(x * 100) / 100

// ---------- dati ----------

export async function loadHoldings(): Promise<Holding[]> {
  const owned = (await db.owned.toArray()).filter((o) => o.inv && o.total > 0)
  const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
  const out: Holding[] = []
  owned.forEach((o, i) => {
    const c = cards[i]
    const h = c && holdingOfCard(c, o)
    if (h) out.push(h)
  })
  for (const u of await db.uniques.where('kind').equals('sigillato').toArray()) {
    const h = holdingOfSealed(u)
    if (h) out.push(h)
  }
  return out.sort((a, b) => b.value - a.value)
}

/** Le vendite salvate con i conti di prima (prezzo unico del listino) si confrontano con quelli di oggi */
async function today2<T extends { key: string; ref?: number; l?: string; f?: 2 }>(list: T[]): Promise<T[]> {
  const old = list.filter((s) => s.ref && !s.f && isWestKey(s.key))
  if (!old.length) return list
  const cards = new Map((await db.cards.bulkGet(old.map((s) => s.key))).filter((c): c is CardRec => !!c).map((c) => [c.key, c]))
  return list.map((s) => (s.ref && !s.f ? { ...s, ref: restate(cards.get(s.key), s.ref, s.l) } : s))
}

export const loadSales = async () => (await today2((await listExtras<Sale>('x:invsale:')).map((x) => (x.v.kind === 'singola' ? x.v : { ...x.v, f: 2 as const })))).sort((a, b) => b.at.localeCompare(a.at))

export interface InvPrefs {
  budget?: number // budget mensile per gli investimenti (€)
}
export const getInvPrefs = async () => (await getExtra<InvPrefs>('x:pref:invest')) ?? {}
export const setInvPrefs = (p: InvPrefs) => putExtra('x:pref:invest', p)

/** Segna (o toglie) una carta come investimento */
export async function setCardInvest(card: CardRec, inv: InvInfo | undefined) {
  const o = await db.owned.get(card.key)
  if (!o) return
  await db.owned.put({ ...o, inv, updatedAt: Date.now() })
  // il nuovo obiettivo arriva subito al controllo notturno (per la notifica)
  if (inv?.target !== o.inv?.target) import('./alerts').then((m) => m.pushWatch()).catch(() => {})
}

export async function setSealedInvest(key: string, inv: InvInfo | undefined) {
  await db.uniques.update(key, { inv, updatedAt: Date.now() })
}

/** «L'ho comprata»: una copia in più, il prezzo pagato si somma, diventa (o resta) un investimento */
export async function buyCardInvest(card: CardRec, price: number, variant: Variant = 'normal') {
  await changeQty(card, variant, 1)
  const o = (await db.owned.get(card.key))!
  await db.owned.put({ ...o, paid: r2((o.paid ?? 0) + price), inv: { ...(o.inv ?? {}), at: o.inv?.at ?? today() }, updatedAt: Date.now() })
}

/** «Segna venduta»: un pezzo in meno, la vendita resta nel registro con il guadagno */
export async function sellOne(h: Holding, got: number) {
  const paidEach = h.paid != null ? r2(h.paid / h.n) : 0
  const sale: Sale = { id: Math.random().toString(36).slice(2, 10), key: h.key, name: h.name, kind: h.kind, paid: paidEach, got: r2(got), at: today(), bought: h.at, ref: h.each, l: mainLang(), f: 2 as const }
  await putExtra(`x:invsale:${sale.id}`, sale)
  if (h.card) {
    const o = await db.owned.get(h.key)
    if (!o) return
    const v = (Object.entries(o.qty).find(([, q]) => (q ?? 0) > 0)?.[0] ?? 'normal') as Variant
    await changeQty(h.card, v, -1)
    const after = (await db.owned.get(h.key))!
    await db.owned.put({ ...after, paid: o.paid != null ? r2(Math.max(0, o.paid - paidEach)) : undefined, inv: after.total > 0 ? after.inv : undefined, updatedAt: Date.now() })
  } else if (h.unique) {
    const n = h.unique.qty ?? 1
    if (n <= 1) await deleteUnique(h.key)
    else await db.uniques.update(h.key, { qty: n - 1, updatedAt: Date.now() })
  }
}

export const deleteSale = (id: string) => deleteExtra(`x:invsale:${id}`)

// ---------- vendite delle doppie (Vendi) e il tuo prezzo ----------

interface SpareSale {
  id: string
  key: string
  name: string
  got: number
  ref: number
  l?: string
  f?: 2
  at: string
  platform: Platform
}

/** Segna venduta una doppia dalla pagina Vendi: una copia in meno e l'app impara a che prezzo vendi */
export async function sellSpare(card: CardRec, copy: Copy, got: number, ref: number, platform: Platform) {
  const sale: SpareSale = { id: Math.random().toString(36).slice(2, 10), key: card.key, name: card.name, got: r2(got), ref, l: copy.l ?? mainLang(), f: 2 as const, at: today(), platform }
  await putExtra(`x:sale:${sale.id}`, sale)
  if (copy.pr) return changePrint(card, copy.pr, -1)
  // se quella copia ha i dettagli segnati se ne va proprio lei, non un'altra uguale di versione
  const lot = (await db.owned.get(card.key))?.lots?.find(
    (l) => l.variant === copy.v && l.lang === copy.l && l.cond === copy.c && !!l.firstEd === !!copy.fe && (l.grade && `${l.grade.by} ${l.grade.score}`) === copy.grade,
  )
  if (lot && lot.n > 1) await saveLot(card, { ...lot, n: lot.n - 1 })
  else if (lot) await deleteLot(card, lot.id)
  await changeQty(card, copy.v, -1)
}

/** Tutte le vendite segnate (doppie e investimenti di carte), con il prezzo di mercato di quel giorno */
export async function loadPastSales(): Promise<PastSale[]> {
  const spare = await today2((await listExtras<SpareSale>('x:sale:')).map((x) => x.v))
  const inv = (await loadSales()).filter((s) => s.kind !== 'sigillato')
  const missing = inv.filter((s) => s.ref == null)
  const hist = new Map((await db.prices.bulkGet(missing.map((s) => s.key))).filter((x) => !!x).map((x) => [x!.key, x!.points]))
  const out: PastSale[] = spare.map((x) => ({ got: x.got, ref: x.ref, at: x.at, platform: x.platform }))
  for (const s of inv) {
    let ref = s.ref
    if (ref == null) {
      // vendite vecchie: il prezzo di quel giorno dallo storico della carta
      const pts = hist.get(s.key)
      ref = pts?.filter((p) => p.d <= s.at).pop()?.p
      if (ref && isWestKey(s.key)) ref = restate(await db.cards.get(s.key), ref)
    }
    if (ref) out.push({ got: s.got, ref, at: s.at, platform: 'cardmarket' })
  }
  return out
}
