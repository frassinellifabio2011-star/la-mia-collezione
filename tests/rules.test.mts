// «Le tue regole»: frase, condizioni e prova sull'ultimo anno
import assert from 'node:assert/strict'
import { matches, nameHit, onlyNew, ruleProblem, ruleText, trial, type Rule } from '../src/lib/rulesCore.ts'

const r: Rule = { id: 'a', on: true, at: 1, who: 'name', v: 'Umbreon', move: { d: 'down', pct: 15, days: 30 }, price: { d: 'under', v: 30 }, oracle: 'compra', via: 'tg', every: 7 }
assert.equal(ruleText(r), 'Se una carta di Umbreon scende del 15% in un mese e costa meno di 30 € e l’Oracolo dice compra')
assert.ok(nameHit('umbreon', 'Umbreon VMAX') && nameHit('Team Rockets', 'Team Rocket’s Mewtwo ex') && !nameHit('Mew', 'Mewtwo'))
assert.equal(ruleProblem(r), undefined)
assert.ok(ruleProblem({ ...r, v: '' }) && ruleProblem({ ...r, move: undefined, price: undefined, oracle: undefined }) && ruleProblem({ ...r, who: 'sealed', price: undefined }))

assert.ok(matches(r, { p: 20, old: 25, verdict: 'compra' }))
assert.ok(!matches(r, { p: 20, old: 25, verdict: 'fermo' }), 'Oracolo non d’accordo')
assert.ok(!matches(r, { p: 20, old: 22, verdict: 'compra' }), 'calo troppo piccolo')
assert.ok(!matches(r, { p: 40, old: 80, verdict: 'compra' }), 'troppo cara')
assert.ok(!matches(r, { p: 20, verdict: 'compra' }), 'senza prezzo vecchio non si sa')
assert.ok(!matches(r, { p: 0.1, old: 0.2, verdict: 'compra' }), 'pochi centesimi')
assert.ok(!matches({ ...r, dup: true }, { p: 20, old: 25, verdict: 'compra', n: 1 }))

// cala una volta sola, poi risale: un calo di 4 settimane un solo avviso, non uno a settimana
const p = Array.from({ length: 110 }, (_, i) => (i >= 80 && i < 86 ? 12 : 20))
const t = trial(r, [{ k: 'k', name: 'Umbreon', sub: '', p }])
assert.equal(t.hits.length, 1)
assert.equal(t.done, 1)
assert.equal(t.up, 1)
assert.equal(trial({ ...r, every: 30 }, [{ k: 'k', name: 'U', sub: '', p }]).hits.length, 1)
// solo prezzo: conta quando ci arriva, non tutte le settimane in cui resta sotto
const only: Rule = { ...r, move: undefined, oracle: undefined, price: { d: 'under', v: 15 } }
assert.ok(onlyNew(only))
assert.equal(trial(only, [{ k: 'k', name: 'U', sub: '', p }]).hits.length, 1)
assert.equal(trial(only, [{ k: 'k', name: 'U', sub: '', p: p.map(() => 10) }]).hits.length, 0, 'era già sotto')
// fuori dall'ultimo anno non conta
assert.equal(trial(r, [{ k: 'k', name: 'U', sub: '', p: p.map((_, i) => (i === 30 ? 5 : 20)) }]).hits.length, 0)
console.log('OK le tue regole')
