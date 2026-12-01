// Carte in salita: quelle che hai e il cui valore è cresciuto molto nell'ultimo mese.
// Il confronto usa lo storico che l'app registra a ogni aggiornamento dei prezzi
// e, per i Pokémon, la media Cardmarket a 30 giorni.
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type CardRec, type SetRec } from '../db'
import { priceFor } from './value'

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
    const since = new Date(Date.now() - 30 * 86400000).toLocaleDateString('sv-SE')
    const out: Riser[] = []
    owned.forEach((o, i) => {
      const card = cards[i]
      if (!card || card.manualPrice != null) return
      const now = priceFor(card)
      if (now == null) return
      const pts = hist[i]?.points ?? []
      // il prezzo di circa un mese fa: il primo punto dello storico negli ultimi 30 giorni, o la media a 30 giorni
      const old = pts.find((p) => p.d >= since && p.d < new Date().toLocaleDateString('sv-SE'))?.p ?? card.market?.avg30
      if (!old || old <= 0) return
      const pct = ((now - old) / old) * 100
      if (pct >= MIN_PCT && now - old >= MIN_GAIN) out.push({ card, now, before: old, pct, copies: o.total, spare: o.total - 1 })
    })
    const sets = new Map((await db.sets.bulkGet([...new Set(out.map((r) => r.card.setKey))])).filter(Boolean).map((s) => [s!.key, s!]))
    for (const r of out) r.set = sets.get(r.card.setKey)
    // prima le doppie (si possono vendere senza perdere la carta), poi il guadagno maggiore
    return out.sort((a, b) => Number(b.spare > 0) - Number(a.spare > 0) || (b.now - b.before) * b.copies - (a.now - a.before) * a.copies)
  })
}
