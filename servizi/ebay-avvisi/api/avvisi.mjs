// Indirizzo che riceve da eBay gli avvisi "un utente ha cancellato il suo account"
// (Marketplace account deletion): eBay lo chiede a ogni app che salva qualcosa preso da eBay.
//
// - GET ?challenge_code=…  eBay controlla che l'indirizzo sia davvero nostro
// - POST                   arriva un avviso: si risponde "ricevuto"
//
// Perché non c'è niente da cancellare qui: l'app non salva mai nome utente, id o codice EIAS di nessuno.
// Degli annunci tiene titolo, prezzo, foto, link e voto del venditore, e scripts/ebay-deals.mjs
// riscrive quell'elenco a ogni giro. Se un giorno l'app salvasse dati che identificano un utente,
// qui andranno controllata la firma di eBay (x-ebay-signature) e fatta la cancellazione.
// Il contenuto degli avvisi non viene né letto né scritto nei registri.
//
// Impostazioni: EBAY_VERIFICATION_TOKEN (32-80 caratteri: lettere, numeri, _ e -) e EBAY_ENDPOINT
// (l'indirizzo completo, identico a quello scritto nel sito di eBay).
import { createHash } from 'node:crypto'

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

export function GET(request) {
  const code = new URL(request.url).searchParams.get('challenge_code')
  if (!code) return json({ error: 'Manca challenge_code' }, 400)
  const token = process.env.EBAY_VERIFICATION_TOKEN ?? ''
  const endpoint = process.env.EBAY_ENDPOINT ?? ''
  if (!/^[\w-]{32,80}$/.test(token) || !endpoint.startsWith('https://')) return json({ error: 'Impostazioni mancanti o sbagliate' }, 500)
  // l'ordine è quello chiesto da eBay: codice + token + indirizzo
  return json({ challengeResponse: createHash('sha256').update(code).update(token).update(endpoint).digest('hex') })
}

export function POST() {
  return new Response(null, { status: 204 })
}
