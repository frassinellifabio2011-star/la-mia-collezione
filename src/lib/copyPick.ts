// Quale copia stai guardando (versione, lingua, condizione): quanto vale e quanto è sicuro quel prezzo
import type { CardRec, Variant } from '../db'
import { trustOf } from '../components/PriceTrust'
import { LANG_LABEL, type CardLang } from './langPriceCore'
import { getExtra } from './extras'
import { daysLeft, seenOf } from './seenCore'
import { readPct } from './buyCore'
import { atLang, condFactor, euro, fitVariant, isFirstEdPrint, isWest, lotNoPrice, lotValue, mainOf, priceFor, printPrice, seenPrice, VARIANT_LABEL, variantsOf } from './value'

export interface CopySel {
  ver: string // versione ('holo'), '1ed' = prima edizione, 'p:<id>' = stampa speciale
  lang?: CardLang // solo le carte occidentali
  cond: string
}
export const RESALE_KEY = 'x:pref:resale'
export const getResalePct = async () => readPct(await getExtra(RESALE_KEY))

const lotOf = (card: CardRec, s: CopySel) => ({ id: '', n: 1, variant: s.ver === '1ed' ? fitVariant(card, 'normal') : (s.ver as Variant), lang: s.lang, cond: s.cond, firstEd: s.ver === '1ed' || undefined })
const printOf = (card: CardRec, s: CopySel) => (s.ver.startsWith('p:') ? card.prints?.find((p) => `p:${p.id}` === s.ver) : undefined)

export const startSel = (card: CardRec): CopySel => ({ ver: fitVariant(card, 'normal'), lang: isWest(card) ? mainOf(card) : undefined, cond: 'NM' })

export function versionsOf(card: CardRec): { id: string; label: string }[] {
  const out = variantsOf(card).map((v) => ({ id: v as string, label: VARIANT_LABEL[v] }))
  // la prima edizione c'è solo nei primi set: se il catalogo non ha la sua stampa, la aggiungo io
  if (!card.prints?.some((p) => isFirstEdPrint(card, p)) && lotNoPrice({ ...card, manualPrice: undefined }, lotOf(card, { ver: '1ed', cond: 'NM' }))) out.push({ id: '1ed', label: 'Prima edizione' })
  for (const p of card.prints ?? []) out.push({ id: `p:${p.id}`, label: p.label })
  return out
}

/** «Holo, italiana, NM» */
export function selLabel(card: CardRec, s: CopySel, version = true): string {
  const vs = versionsOf(card)
  const special = s.ver === '1ed' || s.ver.startsWith('p:')
  return [(version ? vs.length > 1 : special) && vs.find((v) => v.id === s.ver)?.label, s.lang && (s.lang === 'IT' ? 'italiana' : 'inglese'), s.cond].filter(Boolean).join(', ')
}

/** Valore di quella copia; undefined = non si sa */
export function selValue(card: CardRec, s: CopySel): number | undefined {
  const pr = printOf(card, s)
  if (pr) {
    const p = atLang(s.lang ?? mainOf(card), () => printPrice(card, pr))
    return p == null ? undefined : card.manualPrice != null ? p : Math.round(p * condFactor(s.cond) * 100) / 100
  }
  const lot = lotOf(card, s)
  if (lotNoPrice(card, lot)) return undefined
  return (lotValue(card, lot) ?? priceFor(card, lot.variant, s.lang)) || undefined
}

/** «Ho visto questo prezzo» sa ricordare versione, lingua e condizione, ma non le prime edizioni né le altre stampe */
export const canRemember = (card: CardRec, s: CopySel) => isWest(card) && !!s.lang && card.manualPrice == null && s.ver !== '1ed' && !s.ver.startsWith('p:')

export interface CopyTrust {
  level: 'ok' | 'check' | 'weak'
  title: string
  text: string
}
export function selTrust(card: CardRec, s: CopySel): CopyTrust {
  if (card.manualPrice != null) return { level: 'check', title: 'Prezzo scritto da te', text: 'Nella scheda della carta. Vale per ogni versione e condizione.' }
  const value = selValue(card, s)
  const pr = printOf(card, s)
  if (value == null)
    return s.ver === '1ed' || isFirstEdPrint(card, pr)
      ? { level: 'weak', title: 'Prezzo sconosciuto', text: 'Il prezzo che ho è della carta normale: per la prima edizione non lo uso.' }
      : { level: 'weak', title: 'Prezzo sconosciuto', text: 'Non ho ancora un prezzo per questa copia.' }
  const off = Math.round((1 - condFactor(s.cond)) * 100)
  const cond = off ? ` Poi toglie il ${off}% per la condizione.` : ''
  if (pr) return { level: 'check', title: 'Prezzo stimato', text: `${pr.price != null ? 'Dal listino di questa stampa.' : 'Non ha un prezzo suo: parte da quello della carta normale.'}${cond}` }
  const v = lotOf(card, s).variant
  if (s.lang) {
    const mine = seenOf(card.key, v, s.lang, s.cond)
    if (mine) return { level: 'ok', title: 'Prezzo visto da te', text: `${euro(mine.p)} su Cardmarket. Vale ancora ${daysLeft(mine)} giorni.` }
    const nm = seenPrice(card, v, s.lang)
    if (nm) return { level: 'check', title: 'Prezzo stimato', text: `Parte dal prezzo ${nm.exact ? 'Near Mint' : `in ${LANG_LABEL[nm.from.l].toLowerCase()}`} visto da te.${cond}` }
  }
  const t = trustOf(card)
  if (t && t.level !== 'ok') return { level: t.level, title: t.level === 'weak' ? 'Prezzo poco sicuro' : 'Prezzo da controllare', text: `${t.reasons[0]}${cond}` }
  if (off) return { level: 'check', title: 'Prezzo stimato', text: `Parte dal prezzo Near Mint e toglie il ${off}% per la condizione.` }
  if (s.lang === 'IT') return { level: 'check', title: 'Prezzo stimato', text: 'Ricavato dal prezzo inglese.' }
  return { level: 'ok', title: 'Dal listino', text: t?.reasons[0] ?? 'Prezzo di Cardmarket.' }
}
