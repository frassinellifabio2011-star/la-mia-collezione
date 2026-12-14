// Il tuo allenatore
import assert from 'node:assert/strict'
import { coach, coachWarning, type CoachBuy, type CoachSale } from '../src/lib/coachCore.ts'

const b = (w: CoachBuy['w'], p: number, m: number, extra: Partial<CoachBuy> = {}): CoachBuy => ({ k: 'k' + Math.random(), name: 'C', w, p, n: 1, m, ...extra })
// pochi dati: non dice niente
const few = coach([b('fiera', 12, 10)], [])
assert.equal(few.ready, false)
assert.equal(few.progress, 0.1)
assert.equal(few.habits.length, 0)

const buys = [
  ...Array.from({ length: 5 }, () => b('fiera', 12, 10)), // +20% in fiera
  ...Array.from({ length: 4 }, () => b('cardmarket', 9.5, 10)), // −5%
  b('online', 30, 25, { rise: 0.3, now: 20 }),
  b('online', 30, 25, { rise: 0.2, now: 22 }),
  b('online', 30, 25, { rise: 0.25, now: 35 }),
  b('online', 30, 25, { rise: 0.4, now: 18 }),
]
const c = coach(buys, [])
assert.equal(c.ready, true)
const ids = c.habits.map((h) => h.id)
assert.deepEqual(ids, ['salita', 'luogo', 'luogo', 'buonluogo'])
assert.equal(c.habits[0].money, 30) // 10 + 8 + 12 persi sulle 3 scese
assert.equal(c.habits[1].money, 20) // online: 4 × 5 € sopra
assert.match(c.habits.find((h) => h.w === 'fiera')!.text, /\+20%.*cardmarket paghi −5%/)
assert.equal(c.advice, 'Questo mese non comprare carte appena salite: aspetta che si calmino.')

const sales: CoachSale[] = [
  { k: 'a', name: 'A', got: 8, ref: 10, now: 13 },
  { k: 'b', name: 'B', got: 9, ref: 10, now: 12.5 },
  { k: 'c', name: 'C', got: 8.5, ref: 10, now: 12 },
]
const s = coach([], sales)
assert.deepEqual(s.habits.map((h) => [h.id, h.money]), [['presto', 8], ['svendi', 5]])

assert.match(coachWarning(c, { w: 'cardmarket', paid: 10, market: 10, rise: 0.32 })!, /^È salita del 32%/)
assert.match(coachWarning(c, { w: 'fiera', paid: 13, market: 10 })!, /^Alle fiere paghi troppo/)
assert.equal(coachWarning(c, { w: 'fiera', paid: 10.5, market: 10 }), undefined)
assert.equal(coachWarning(few, { w: 'fiera', paid: 30, market: 10 }), undefined)
console.log('OK allenatore')
