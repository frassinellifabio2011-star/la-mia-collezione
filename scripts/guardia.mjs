// Controlla che i dati automatici siano freschi e, se qualcosa è fermo, avvisa (telefono e Telegram), al massimo ogni 3 giorni.
// Gira insieme agli affari su eBay (più volte al giorno), quindi si accorge anche se i lavori della notte non partono proprio.
// Segreti: FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, TELEGRAM_BOT_TOKEN (facoltativo)
import admin from 'firebase-admin'
import webpush from 'web-push'
import { checkSources, lateText } from '../src/lib/statoCore.ts'

const APP = 'https://frassinellifabio2011-star.github.io/la-mia-collezione/'
const DATI = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/stato.json'
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')) })
const fs = admin.firestore()

const night = await fetch(DATI).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
const live = (await fs.collection('prices').doc('_stato').get()).data() ?? {}
const checks = checkSources({ ...night, ...live })
for (const c of checks) console.log(`${c.late ? 'FERMO ' : 'ok    '}${c.label}: ${c.days} giorni (limite ${c.max})`)
const body = lateText(checks)
if (!body) process.exit(0)

webpush.setVapidDetails(APP, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY)
const msg = { title: 'Alcuni dati non si aggiornano', body, url: `${APP}#/profilo#dati`, tag: 'dati' }
const TG = process.env.TELEGRAM_BOT_TOKEN
let n = 0
for (const d of (await fs.collection('users').get()).docs) {
  const u = d.data()
  if (Date.now() - (u.sent?.dati ?? 0) < 3 * 86400000) continue
  let ok = false
  if (TG && u.tg?.chat && u.tg?.opt?.avvisi !== false) {
    const r = await fetch(`https://api.telegram.org/bot${TG}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: u.tg.chat, text: `${msg.title}\n${body}` }),
    }).catch(() => undefined)
    ok = !!r?.ok
  }
  if (u.push)
    try {
      await webpush.sendNotification(JSON.parse(u.push), JSON.stringify(msg), { TTL: 12 * 3600 })
      ok = true
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await d.ref.update({ push: null })
    }
  if (ok) {
    await d.ref.update({ 'sent.dati': Date.now() })
    n++
  }
}
console.log(`Avvisi mandati: ${n}`)
process.exit(0)
