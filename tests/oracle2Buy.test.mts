// Oracolo 2, "compra adesso?": gli alberi imparano una regola nascosta e il segnale si accende solo se batte il caso
import assert from 'node:assert/strict'
import { buyProb, buyStat, rng, trainBuy, type BuyRow } from '../src/lib/oracle2Buy.ts'

// regola nascosta: sale se è sotto il suo massimo (f0 < -0.2) e il set va bene (f1 > 0); il resto è rumore
const rnd = rng(3)
const make = (n: number): BuyRow[] =>
  Array.from({ length: n }, () => {
    const f = [rnd() - 0.7, rnd() - 0.5, rnd(), rnd()]
    const yes = f[0] < -0.2 && f[1] > 0
    return { f, lab: (yes ? rnd() < 0.9 : rnd() < 0.3) ? 1 : 0 }
  })
const m = trainBuy(make(6000), { trees: 60, minLeaf: 100 })
const test = make(2000)
const res = test.map((r) => ({ p: buyProb(m, r.f), lab: r.lab }))
const st = buyStat(res, 0.65)
assert.ok(st.on, `segnale acceso: ${JSON.stringify(st)}`)
assert.ok(st.prec > 0.8, `precisione ${st.prec}`)
assert.ok(buyProb(m, [-0.5, 0.3, 0.5, 0.5]) > 0.75)
assert.ok(buyProb(m, [0.2, -0.3, 0.5, 0.5]) < 0.45)
console.log('OK impara la regola')

// segnale che non batte il caso: spento
const coin = Array.from({ length: 1000 }, () => ({ p: rnd(), lab: rnd() < 0.6 ? 1 : 0 }))
assert.equal(buyStat(coin, 0.65).on, false)
assert.equal(buyStat([{ p: 0.9, lab: 1 }], 0.65).on, false, 'troppo poche prove')
console.log('OK si spegne quando non serve')
