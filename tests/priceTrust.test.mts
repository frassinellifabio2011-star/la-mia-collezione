// Prezzi sicuri
import assert from 'node:assert/strict'
import { priceTrust } from '../src/lib/priceTrustCore.ts'

const now = new Date('2026-12-14T12:00:00').getTime()
const D = 86400000
// affidabile: vendite regolari, aggiornato ieri
const ok = priceTrust({ price: 32.2, market: { low: 29.5, avg1: 31, avg7: 32, avg30: 33 }, at: now - D, now })!
assert.equal(ok.level, 'ok')
assert.match(ok.reasons.join(' '), /vicine \(31,00 €–33,00 €\)/)
assert.match(ok.reasons.join(' '), /In vendita da 29,50 €/)
assert.equal(ok.safe, undefined)
// da controllare: salito del 60% in una settimana, vendite del mese a 30
const hist = [{ d: '2026-12-05', p: 30 }, { d: '2026-12-07', p: 30 }, { d: '2026-12-13', p: 48 }]
const sp = priceTrust({ price: 48, market: { avg1: 47, avg7: 40, avg30: 30 }, at: now - D, hist, now })!
assert.equal(sp.level, 'check')
assert.match(sp.reasons[0], /salito del 60% in una settimana.*30,00 €.*ordine finto/)
assert.equal(sp.safe, 30)
assert.match(sp.advice!, /per comprare conta 30,00 €/)
// poco sicuro: poche vendite e fermo da 4 mesi
const weak = priceTrust({ price: 6.8, market: { low: 5 }, note: 'poche', at: now - 125 * D, now })!
assert.equal(weak.level, 'weak')
assert.match(weak.reasons.join(' '), /Quasi nessuna vendita.*fermo da 4 mesi/)
// prezzo americano convertito
assert.equal(priceTrust({ price: 10, jp: true, at: now, now })!.level, 'check')
// niente prezzo: niente giudizio
assert.equal(priceTrust({ price: undefined }), undefined)
// prezzi di pochi centesimi: le oscillazioni non contano
assert.equal(priceTrust({ price: 0.4, market: { avg1: 0.2, avg7: 0.3, avg30: 0.2 }, at: now, now })!.level, 'ok')
console.log('OK prezzi sicuri')
