// Carte in salita: quelle che hai e il cui valore è cresciuto molto nell'ultimo mese.
// Il confronto usa lo storico che l'app registra a ogni aggiornamento dei prezzi
// e, per i Pokémon, la media Cardmarket a 30 giorni.
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type CardRec, type SetRec } from '../db'
import { fitVariant, histOf, marketOf, priceFor, fromUs } from './value'
import { riseOf } from './forecast'

export interface Riser {
  card: CardRec
  set?: SetRec
  now: number
  before: number
  pct: number
  copies: number
  spare: number // copie in più (doppie): quelle da vendere
}

const MIN_PCT = 25 // almeno +25%
const MIN_GAIN = 1 // e almeno 1 € in più a copia

export function useRisers() {
  return useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && o.game !== 'custom')
    if (!owned.length) return [] as Riser[]
    const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
    const hist = await db.prices.bulkGet(owned.map((o) => o.cardKey))
    const out: Riser[] = []
    owned.forEach((o, i) => {
      const card = cards[i]
      if (!card || card.manualPrice != null || fromUs(card)) return
      const today = priceFor(card, fitVariant(card, 'normal'))
      if (today == null) return
      const r = riseOf(histOf(card, hist[i]?.points) ?? [], today, marketOf(card))
      if (r && r.pct >= MIN_PCT && r.now - r.before >= MIN_GAIN) out.push({ card, now: r.now, before: r.before, pct: r.pct, copies: o.total, spare: o.total - 1 })
    })
    const sets = new Map((await db.sets.bulkGet([...new Set(out.map((r) => r.card.setKey))])).filter(Boolean).map((s) => [s!.key, s!]))
    for (const r of out) r.set = sets.get(r.card.setKey)
    // prima le doppie (si possono vendere senza perdere la carta), poi il guadagno maggiore
    return out.sort((a, b) => Number(b.spare > 0) - Number(a.spare > 0) || (b.now - b.before) * b.copies - (a.now - a.before) * a.copies)
  })
}
