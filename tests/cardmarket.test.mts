// Prezzi Cardmarket precisi: prezzo stabile, collegamento al prodotto giusto, link esatto.
// I casi vengono da carte vere (listino Cardmarket dell'8 dicembre 2026).
import assert from 'node:assert/strict'
import { baseName, checkLink, cmCode, productMatch, stablePrice, type CmRow } from '../src/lib/cmCore.ts'

const row = (id: number, name: string, trend: number | null, avg1: number | null, avg7: number | null, avg30: number | null): CmRow => [id, name, trend, avg1, avg7, avg30, null, null, null, null, null, null, null, null]

// prezzo stabile
assert.deepEqual(stablePrice({ trend: 309.18, avg1: 299.99, avg7: 324.69, avg30: 314.53 }), { price: 309.18, note: undefined })
// Rayquaza EX di Roaring Skies: tendenza 0,02 € ma vendite intorno ai 19 €
const r = stablePrice({ trend: 0.02, avg1: 19.99, avg7: 18.76, avg30: 103.53 })
assert.equal(r.note, 'salto')
assert.ok(r.price! > 15 && r.price! < 25, `prezzo ${r.price}`)
assert.deepEqual(stablePrice({ trend: 0.07, avg1: 0.04, avg7: 0.04, avg30: 0.05 }), { price: 0.07, note: undefined }, 'centesimi: si tiene la tendenza')
assert.equal(stablePrice({ trend: 187.12, avg: 171.75 }).note, 'poche')
assert.deepEqual(stablePrice({ trend: 299.99, avg1: 299.99, avg7: 299.99, avg30: 299.99 }), { price: 299.99, note: 'poche' }, 'medie identiche: ha venduto una volta sola')
assert.equal(stablePrice({ trend: 7.99, avg1: null, avg7: 7.99, avg30: 7.99 }).note, 'poche')
assert.equal(stablePrice({ trend: 0.3, avg1: 0.3, avg7: 0.3, avg30: 0.3 }).note, undefined, 'centesimi uguali per caso')
assert.equal(stablePrice({ trend: 10, avg1: 10, avg7: 10.2, avg30: 9.8, still: 6 }).note, undefined)
assert.deepEqual(stablePrice({ trend: 10, avg1: 10, avg7: 10.2, avg30: 9.8, still: 7 }), { price: 10, note: 'poche' }, 'medie ferme da una settimana')
assert.equal(stablePrice({ trend: 10, avg7: 10.2, avg30: 9.8, still: 9, 'trend-holo': 4, 'avg7-holo': 4.1, 'avg30-holo': 3.9 }, true).note, undefined, 'la reverse si guarda da sola')
assert.equal(stablePrice({ trend: 4.1, avg7: 4.65, avg30: 1.92, 'trend-holo': 0 }, true).price, undefined, 'reverse a zero = nessun prezzo')
assert.equal(stablePrice({ trend: 3.01, avg7: 2.43, 'trend-holo': 4.1, 'avg7-holo': 4.65, 'avg30-holo': 1.92 }, true).price, 4.38, 'tendenza sopra le vendite: contano le vendite')
console.log('OK prezzo stabile')

// nomi e attacchi
assert.equal(baseName('Charizard ex [Brave Wing | Explosive Vortex]'), 'charizard ex')
assert.equal(productMatch({ name: 'M Rayquaza EX', attacks: ['Emerald Break'] }, 'MRayquaza EX [Emerald Break]'), 3)
assert.equal(productMatch({ name: 'Rayquaza EX', attacks: ['Intensifying Burn', 'Dragon Pulse'] }, 'Rayquaza EX [Dragon Claw | Dragon Strike]'), 0, 'stesso nome, altri attacchi')
assert.equal(productMatch({ name: 'Espathra ex', attacks: ['Psy Ball', 'Dazzling Gaze'] }, 'Espathra ex [Dazzling Glare | Psychic Ball]'), 3, 'attacchi scritti un po\' diversi')
assert.ok(productMatch({ name: 'Nidoran♀', attacks: ['Poison Horn'] }, 'Nidoran [F] [Poison Horn]') > 0)
assert.ok(productMatch({ name: 'Impostor Professor Oak' }, 'Imposter Professor Oak') > 0)
assert.ok(productMatch({ name: 'Regieleki VMAX', attacks: ['Max Thunder and Lightning', 'Transistor'] }, 'Regieleki VMAX [Transistor | Max Thunder and Lightning]') === 3)
assert.ok(productMatch({ name: 'Sandile', attacks: ['Bite'] }, 'Sandile [Bite | SIT]') === 3, 'sigle tra le quadre')
console.log('OK nomi e attacchi')

// collegamenti
const ros: CmRow[] = [
  row(282728, 'Rayquaza EX [Dragon Claw | Dragon Strike]', 0.02, 19.99, 18.76, 103.53),
  row(282729, 'MRayquaza EX [Dragon Ascent]', 81.73, 69.95, 76.85, 84.18),
  row(282743, 'Rayquaza EX [Intensifying Burn | Dragon Pulse]', 33.61, 37, 33.49, 43.48),
  row(282744, 'MRayquaza EX [Emerald Break]', 55.67, 22.5, 57.18, 75.86),
  row(282772, 'Rayquaza EX [Intensifying Burn | Dragon Pulse]', 336.65, 855, 304.29, 326.62),
  row(282773, 'MRayquaza EX [Emerald Break]', 219.84, 70, 300.85, 302.95),
]
const none = new Set<number>()
assert.deepEqual(checkLink({ name: 'Rayquaza EX', attacks: ['Dragon Claw', 'Dragon Strike'] }, 282728, ros, none, 18), { id: 282728 }, 'collegamento giusto')
assert.deepEqual(checkLink({ name: 'Rayquaza EX', attacks: ['Intensifying Burn', 'Dragon Pulse'] }, 282728, ros, none, 52.28), { id: 282743, fixed: true }, 'altro Rayquaza: corretto')
assert.deepEqual(checkLink({ name: 'Rayquaza EX', attacks: ['Intensifying Burn', 'Dragon Pulse'] }, 282728, ros, new Set([282743]), 301.62), { id: 282772, fixed: true }, 'la versione segreta')
assert.deepEqual(checkLink({ name: 'M Rayquaza EX', attacks: ['Emerald Break'] }, undefined, ros, none, 95.23), { id: 282744, fixed: true }, 'collegamento mancante')
assert.deepEqual(checkLink({ name: 'M Rayquaza EX', attacks: ['Emerald Break'] }, undefined, ros, new Set([282744]), 650.18), { id: 282773, fixed: true })
assert.equal(checkLink({ name: 'M Rayquaza EX', attacks: ['Emerald Break'] }, undefined, ros, none).wrong, true, 'due versioni e nessun prezzo per scegliere')

// Cosmic Eclipse: il Pikachu comune era collegato a quello raro da 131 €
const cec: CmRow[] = [row(398534, 'Pikachu [Nuzzle | Volt Tackle]', 130.96, 104.45, 120.72, 135.46), row(407979, 'Pikachu [Nuzzle | Volt Tackle]', 2.14, 1.61, 4.43, 3.23)]
assert.deepEqual(checkLink({ name: 'Pikachu', attacks: ['Nuzzle', 'Volt Tackle'] }, 398534, cec, none, 2.12), { id: 407979, fixed: true })
assert.deepEqual(checkLink({ name: 'Pikachu', attacks: ['Nuzzle', 'Volt Tackle'] }, 398534, cec, new Set([407979]), 178), { id: 398534 }, 'il raro resta il raro')
// Silver Tempest: due Wallace con prezzi americani ed europei invertiti, il collegamento di TCGdex resta
const sit: CmRow[] = [row(682242, 'Wallace', 9.91, 9, 9.5, 10), row(682257, 'Wallace', 5.82, 5.5, 5.9, 6)]
assert.deepEqual(checkLink({ name: 'Wallace' }, 682242, sit, none, 5.43), { id: 682242 })
console.log('OK collegamenti')

// link esatto
assert.equal(cmCode('MEW', '199', 'sv'), 'MEW199')
assert.equal(cmCode('SVI', '25', 'sv'), 'SVI025')
assert.equal(cmCode('BS', '4', 'base'), undefined, 'set vecchi: le sigle di Cardmarket sono diverse')
assert.equal(cmCode('SIT', '138', 'swsh'), undefined)
assert.equal(cmCode('SVI', 'TG05', 'sv'), undefined)
console.log('OK link esatto')

// Expedition: Fearow olografica (n. 11) e normale (n. 45) hanno lo stesso nome e gli stessi attacchi su Cardmarket,
// e TCGdex le collega entrambe al prodotto olografico. Il prezzo americano sceglie la versione giusta.
{
  const exp: CmRow[] = [
    [274886, 'Fearow [Clutch | Supersonic Flight]', 98.42, 70, 51.24, 100.86, 4.5, 34.72],
    [274920, 'Fearow [Clutch | Supersonic Flight]', 3.11, 4, 4.58, 6.09, 1, 3.5],
  ] as CmRow[]
  const card = { name: 'Fearow', attacks: ['Clutch', 'Supersonic Flight'] }
  assert.deepEqual(checkLink(card, 274886, exp, new Set(), 12.3), { id: 274920, fixed: true }, 'la normale va sul prodotto normale')
  assert.deepEqual(checkLink(card, 274886, exp, new Set([274886]), 12.3), { id: 274920, fixed: true })
  assert.equal(checkLink(card, 274886, exp, new Set(), 68.8).id, 274886, 'l’olografica resta sul suo')
  console.log('OK versioni gemelle (Expedition)')
}
