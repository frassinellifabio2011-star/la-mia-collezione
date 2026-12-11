// L'indirizzo che riceve gli avvisi di eBay (servizi/ebay-avvisi)
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
// @ts-ignore file .mjs senza tipi
import { GET, POST } from '../servizi/ebay-avvisi/api/avvisi.mjs'

const URL_ = 'https://esempio.test/api/avvisi'
const TOKEN = 'prova_prova-prova_prova-prova_prova-1234'
const ask = (q = '') => GET(new Request(URL_ + q))

// senza impostazioni non deve rispondere con un codice sbagliato
delete process.env.EBAY_VERIFICATION_TOKEN
delete process.env.EBAY_ENDPOINT
assert.equal(ask('?challenge_code=123').status, 500)

process.env.EBAY_ENDPOINT = URL_
process.env.EBAY_VERIFICATION_TOKEN = 'corto'
assert.equal(ask('?challenge_code=123').status, 500)

process.env.EBAY_VERIFICATION_TOKEN = TOKEN
assert.equal(ask().status, 400)
const r = ask('?challenge_code=a%2Bb123')
assert.equal(r.status, 200)
assert.equal(r.headers.get('content-type'), 'application/json')
assert.deepEqual(await r.json(), { challengeResponse: createHash('sha256').update('a+b123' + TOKEN + URL_).digest('hex') })

// gli avvisi si confermano subito
assert.equal(POST().status, 204)
console.log('ebayAvvisi: ok')
