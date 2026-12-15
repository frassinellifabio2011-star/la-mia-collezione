// Investimenti e valore per condizioni: calcoli senza database
import assert from 'node:assert/strict'
import { heldFor, holdingOfCard, holdingOfSealed, netSale, reached, summarize } from '../src/lib/investCore.ts'
import { condFactor, fullValue, lotValue, ownedValue } from '../src/lib/value.ts'
import { DEFAULT_FEES } from '../src/lib/sell.ts'
import type { CardRec, OwnedRec, UniqueRec } from '../src/db.ts'
import { atLang } from '../src/lib/value.ts'
// prezzi senza lingua: qui si provano i conti, la lingua ha la sua prova (langPrice.test.mts)
const ownedValue0: typeof ownedValue = (...a) => atLang('raw', () => ownedValue(...a))
const fullValue0: typeof fullValue = (...a) => atLang('raw', () => fullValue(...a))
const lotValue0: typeof lotValue = (...a) => atLang('raw', () => lotValue(...a))
const holdingOfCard0: typeof holdingOfCard = (...a) => atLang('raw', () => holdingOfCard(...a))

const card = { key: 'pokemon:sv03-125', game: 'pokemon', setKey: 'pokemon:sv03', name: 'Charizard ex', num: '125', prices: { normal: 12 } } as unknown as CardRec
const owned = (lots: OwnedRec['lots'], extra: Partial<OwnedRec> = {}): OwnedRec => ({ cardKey: card.key, setKey: card.setKey, game: 'pokemon', qty: { normal: 4 }, total: 4, lots, updatedAt: 0, ...extra })

// ---------- valore per condizioni ----------
assert.equal(condFactor('NM'), 1)
assert.equal(condFactor('EX'), 0.85)
assert.equal(condFactor(undefined), 1)
const o = owned([
  { id: 'a', variant: 'normal', n: 2, cond: 'NM' },
  { id: 'b', variant: 'normal', n: 1, cond: 'EX' },
  { id: 'c', variant: 'normal', n: 1, cond: 'PL' },
])
assert.equal(lotValue0(card, o.lots![1]), 10.2)
assert.equal(ownedValue0(card, o), 39, '2×12 + 10,20 + 4,80')
assert.equal(fullValue0(card, o), 48, 'senza sconti')
assert.equal(ownedValue0(card, owned(undefined)), 48, 'copie senza dettagli: prezzo pieno')
assert.equal(ownedValue0(card, owned([{ id: 'g', variant: 'normal', n: 1, cond: 'EX', value: 50 }])), 50 + 36, 'il tuo valore vince sulle condizioni')
assert.equal(ownedValue0({ ...card, manualPrice: 20 } as CardRec, o), 80, 'prezzo scritto da te: niente sconto')
console.log('OK valore per condizioni')

// ---------- investimenti ----------
assert.equal(netSale(100, DEFAULT_FEES.cardmarket), 94.7, '100 − 5% − 0,30 di imballo')
const inv = holdingOfCard0(card, owned(undefined, { paid: 30, inv: { at: '2026-12-02', target: 11 } }))!
assert.equal(inv.kind, 'singola')
assert.equal(inv.value, 48)
assert.equal(inv.each, 12)
assert.deepEqual(reached([inv]).map((h) => h.key), [card.key], 'vale 12, obiettivo 11: raggiunto')
assert.equal(holdingOfCard0(card, owned(undefined)), undefined, 'non è un investimento')
const graded = holdingOfCard0(card, owned([{ id: 'g', variant: 'normal', n: 1, grade: { by: 'PSA', score: '10' }, value: 200 }], { inv: { at: '2026-11-01' } }))!
assert.equal(graded.kind, 'gradata')

const box = { key: 'unique:x', kind: 'sigillato', title: 'Elite Trainer Box', qty: 2, paid: 60, value: 80, photos: [], createdAt: 0, inv: { at: '2026-12-05' } } as UniqueRec
const hb = holdingOfSealed(box)!
assert.equal(hb.paid, 120, 'pagato per pezzo × pezzi')
assert.equal(hb.value, 160)

const s = summarize([inv, hb], [{ id: '1', key: 'k', name: 'X', kind: 'singola', paid: 10, got: 25, at: '2026-12-10', bought: '2026-12-01' }], DEFAULT_FEES.cardmarket, '2026-12')
assert.equal(s.paid, 150)
assert.equal(s.value, 208)
assert.equal(s.gain, 58)
assert.equal(s.spentMonth, 160, '30 + 120 comprati a dicembre + 10 del pezzo già rivenduto')
assert.equal(s.sold, 15)
assert.equal(s.net, Math.round((4 * netSale(12) - 30 + 2 * netSale(80) - 120) * 100) / 100)
console.log('OK investimenti')

const day = (d: string) => new Date(d + 'T12:00:00').getTime()
assert.equal(heldFor('2026-12-13', day('2026-12-13')), 'da oggi')
assert.equal(heldFor('2026-12-03', day('2026-12-13')), 'da 10 giorni')
assert.equal(heldFor('2026-08-13', day('2026-12-13')), 'da 4 mesi')
console.log('OK da quanto tempo')
