// Richieste a TCGdex dagli script di GitHub.
// Dal 2 dicembre 2026 il server di TCGdex raggiunto da GitHub ha il certificato scaduto
// (quello raggiunto dall'Italia è valido). Con l'ok del proprietario del progetto accettiamo SOLO questo caso:
// certificato intestato ad api.tcgdex.net, unico difetto la scadenza, scaduto da meno di 30 giorni.
// Si leggono solo prezzi pubblici (GET). Qualunque altro problema di sicurezza fa fallire la richiesta,
// e quando il certificato torna valido si usa di nuovo il controllo normale.
import https from 'node:https'
import tls from 'node:tls'

const HOST = 'api.tcgdex.net'
const MAX_EXPIRED_DAYS = 30
let warned = false

function request(url, strict) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { Accept: 'application/json', 'User-Agent': 'LaMiaCollezione/1.0' }, rejectUnauthorized: strict, timeout: 20000 }, (res) => {
      if (!strict) {
        const sock = res.socket
        const cert = sock.getPeerCertificate()
        const err = sock.authorizationError
        const expiredDays = (Date.now() - new Date(cert.valid_to).getTime()) / 86400000
        const nameOk = tls.checkServerIdentity(HOST, cert) === undefined
        const errCode = typeof err === 'string' ? err : err?.code
        if (!(errCode === 'CERT_HAS_EXPIRED' && nameOk && expiredDays >= 0 && expiredDays < MAX_EXPIRED_DAYS)) {
          res.destroy()
          return reject(new Error(`certificato TCGdex non accettato (${errCode ?? 'sconosciuto'})`))
        }
        if (!warned) {
          warned = true
          console.log(`  Attenzione: il certificato di ${HOST} è scaduto da ${expiredDays.toFixed(1)} giorni; accettato (solo lettura, meno di ${MAX_EXPIRED_DAYS} giorni).`)
        }
      }
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (c) => (body += c))
      res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, json: async () => JSON.parse(body) }))
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
  })
}

/** Come fetch, ma solo GET verso TCGdex */
export async function tcgdexFetch(url) {
  if (new URL(url).hostname !== HOST) throw new Error('solo TCGdex')
  try {
    return await request(url, true)
  } catch (e) {
    if (e.code !== 'CERT_HAS_EXPIRED') throw e
    return request(url, false)
  }
}
