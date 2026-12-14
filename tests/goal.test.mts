// Obiettivo con piano di più mesi
import assert from 'node:assert/strict'
import { addMonths, makeGoalPlan, monthsBetween, order, type GoalCard } from '../src/lib/goalCore.ts'

assert.equal(addMonths('2026-12', 1), '2027-01')
assert.equal(addMonths('2026-11', 14), '2028-01')
assert.equal(monthsBetween('2026-12', '2027-06'), 7)
const c = (key: string, eur: number, trend?: 'up' | 'down'): GoalCard => ({ key, name: key, num: '1', eur, trend })
const cards = [c('a', 10), c('b', 30, 'down'), c('c', 5, 'up'), c('d', 60), c('e', 0)]
assert.deepEqual(order(cards.slice(0, 4)).map((x) => x.key), ['c', 'a', 'd', 'b'])
assert.deepEqual(order(cards.slice(0, 4), 1).map((x) => x.key), ['c', 'a', 'b', 'd'])
const p = makeGoalPlan(cards, '2026-12', '2027-02', 40)
// c 5 + a 10 = 15 a dicembre; d 60 → cumulato 75 → gennaio; b 30 → 105 → febbraio (3 mesi × 40 = 120)
assert.deepEqual(p.months.map((m) => [m.ym, m.items.map((x) => x.key).join(''), m.total]), [['2026-12', 'ca', 15], ['2027-01', 'd', 60], ['2027-02', 'b', 30]])
assert.equal(p.total, 105)
assert.equal(p.end, '2027-02')
assert.equal(p.onTime, true)
assert.equal(p.needed, 35) // 105 in 3 mesi
assert.equal(p.noPrice, 1)
assert.equal(makeGoalPlan(cards, '2026-12', '2027-02', 30).end, '2027-03') // 105 / 30 = 3,5 mesi
assert.equal(makeGoalPlan(cards, '2026-12', '2027-02', 30).onTime, false)
console.log('OK obiettivo')
