// Oracolo 2 e mazzi: verdetti, giudizio sul passato, modello che impara, confronto delle liste
import assert from 'node:assert/strict'
import { cls2, feat2, fit2, judge2, numKey, pred2, verdict2, shown2, adviceOf } from '../src/lib/oracle2.ts'
import { matchPokemon, type PkDeck } from '../src/lib/deckMatch.ts'

assert.equal(cls2('Special Illustration Rare'), 'sir')
assert.equal(cls2('Double Rare'), 'doppia')
assert.equal(numKey('006'), '6')
assert.equal(numKey('tg05'), 'TG05')
console.log('OK rarità e numeri')

assert.equal(verdict2([-0.02, -0.12, -0.05]).v, 'aspetta')
assert.equal(verdict2([0.02, 0.05, 0.1]).v, 'compra')
assert.equal(verdict2([0, 0, 0]).v, 'fermo')
console.log('OK verdetti')

// aspetta giusto se dopo è scesa di almeno il 5%; fermo giusto se è rimasta lì
assert.equal(judge2('aspetta', [10, 9.8, 9.4, 9.6, 9.9, 10, 10, 10]), true)
assert.equal(judge2('aspetta', [10, 10.2, 10.5, 11, 11, 11, 11, 11]), false)
assert.equal(judge2('fermo', [10, 10.1, 9.9, 10, 10.2, 10, 10.1, 10]), true)
assert.equal(judge2('fermo', [10, 11, 12, 13, 14, 15, 16, 17]), false)
assert.equal(judge2('compra', [10, 10.2, 10.5, 11, 11.2]), undefined) // troppo poco dopo
console.log('OK giudizio sul passato')

// il modello impara un legame semplice: chi è sopra la sua media torna giù
const X: number[][] = []
const y: number[] = []
for (let i = 0; i < 3000; i++) {
  const p = Array.from({ length: 14 }, (_, k) => 10 * (1 + 0.3 * Math.sin(i + k * 0.3)))
  const f = feat2({ ageW: 50, p, cls: 'ultra', setM: 0, month: 6, sinceNewW: 5 })!
  X.push(f)
  y.push(-0.5 * f[4])
}
const m = fit2(X, y)
const hi = feat2({ ageW: 50, p: [...Array(13).fill(10), 14], cls: 'ultra', setM: 0, month: 6, sinceNewW: 5 })!
assert.ok(pred2(m, hi) < -0.05, String(pred2(m, hi)))
console.log('OK il modello impara il ritorno alla media')

const deck: PkDeck = {
  id: 'x', name: 'Prova', share: 0.1, trend: 'stabile', from: { tour: 't', placing: 1, players: 64, date: '2026-12-01' },
  cards: [
    { k: 'p', c: 3, n: 'Riolu', s: 'MEG 76', id: 'me01-076', ids: ['me01-076', 'sv04-100'], eur: 0.2, img: null },
    { k: 't', c: 4, n: 'Ultra Ball', s: 'MEG 131', id: 'me01-131', ids: ['me01-131', 'sv01-196'], eur: 0.3, img: null },
    { k: 'e', c: 9, n: 'Fighting Energy', s: 'MEE 14', id: 'mee-014', ids: [], eur: 0.05, img: null, b: 1 },
  ],
}
const r = matchPokemon(deck, new Map([['me01-076', 1], ['sv04-100', 5], ['sv01-196', 2]]))
assert.equal(r.total, 7) // le energie base non contano
assert.equal(r.have, 5) // 3 Riolu (anche ristampe) + 2 Ultra Ball
assert.equal(r.missing, 2)
assert.equal(r.cost, 0.4) // 0,60 nel listino: in italiano (stima) −34%
console.log('OK mazzo: ristampe contano, energie base escluse, costo delle mancanti')

// il consiglio mostrato: stesso conto sul telefono e nella verifica
{
  const st = (on: boolean) => ({ on, prec: 0.8, base: 0.5, n: 500, tot: 1000 })
  const m = { buy: { thr: 0.65, weeks: 60, cls: { ultra: st(true), sir: st(false), base: st(true) } }, wait: { thr: 0.7, weeks: 60, cls: { ultra: st(true), sir: st(true), base: st(false) } } }
  const down: [number, number, number] = [-0.1, -0.15, -0.2]
  assert.equal(shown2([0, 0, 0], 'ultra', m, 0.2, 0.75), 'aspetta', 'lo dicono gli alberi')
  assert.equal(shown2([0, 0, 0], 'ultra', m, 0.9, 0.75), 'aspetta', 'aspetta vince su compra')
  assert.equal(shown2([0, 0, 0], 'ultra', m, 0.7, 0.1), 'compra')
  assert.equal(shown2(down, 'ultra', m, 0.2, 0.3), 'fermo', 'dove gli alberi funzionano decidono loro')
  assert.equal(shown2(down, 'base', m, 0.2, null), 'aspetta', 'sulle comuni decide la previsione')
  assert.equal(shown2(down, 'ultra', m, 0.2), 'aspetta', 'dati vecchi senza probabilità: la previsione')
  assert.equal(shown2([0.1, 0.1, 0.2], 'sir', m, 0.9, 0.1), 'fermo', 'compra spento per questa famiglia')
  const a = adviceOf([
    { cls: 'ultra', v: 'aspetta', buyOk: 0, waitOk: 1 },
    { cls: 'ultra', v: 'fermo', buyOk: 1, waitOk: 0 },
    { cls: 'base', v: 'compra', buyOk: 1, waitOk: 0 },
    { cls: 'base', v: 'fermo', buyOk: 1, waitOk: 0 },
  ])
  assert.equal(a.given, 2)
  assert.deepEqual(a.cls.all, { aspetta: [1, 1, 0.5], compra: [1, 1, 1] }, 'a caso pesato sulla stessa famiglia')
  console.log('OK consiglio mostrato e pagella alla pari col caso')
}
