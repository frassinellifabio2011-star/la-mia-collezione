// Accesso al Firebase dell'app dal servizio del bot. Impostazione FIREBASE_SA = il JSON dell'account di servizio
// (lo stesso che GitHub usa per gli avvisi), messo solo nelle impostazioni di Vercel.
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { createHash } from 'node:crypto'

export const APP_KEY = 'AIzaSyAt9uEmU_t7d8RilcjQzY65Vr9tCVbPjoU' // chiave web pubblica dell'app (non è un segreto)

/** Legge la chiave di Firebase anche se è stata incollata non perfetta (righe in più, graffa mancante…):
 *  servono solo progetto, email e chiave privata */
export function saCred(raw = process.env.FIREBASE_SA ?? '') {
  const t = raw.trim().replace(/^['"`]|['"`]$/g, '')
  try {
    const j = JSON.parse(t)
    if (j.private_key) return { projectId: j.project_id, clientEmail: j.client_email, privateKey: j.private_key }
  } catch {
    /* non è JSON perfetto: cerco i tre campi */
  }
  const field = (k) => new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(t)?.[1]
  const pk = field('private_key')
  if (!pk || !field('client_email')) return undefined
  return { projectId: field('project_id'), clientEmail: field('client_email'), privateKey: JSON.parse(`"${pk}"`) }
}

export function db() {
  if (!getApps().length) {
    const c = saCred()
    if (!c) throw new Error('FIREBASE_SA non valida: incolla di nuovo tutto il file JSON')
    initializeApp({ credential: cert(c) })
  }
  return getFirestore()
}

export const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN ?? ''
/** Parola segreta che Telegram rimanda a ogni messaggio: ricavata dal codice del bot, così non serve un'altra impostazione */
export const hookSecret = () => createHash('sha256').update('lmc:' + TOKEN()).digest('hex').slice(0, 40)

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' },
  })
export const preflight = () => new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST' } })

/** Chi sta chiamando dall'app: controlla l'accesso anonimo di Firebase e restituisce il suo uid */
export async function whoIs(request) {
  const tok = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!tok) return undefined
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${APP_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: tok }),
  })
  if (!r.ok) return undefined
  return (await r.json()).users?.[0]?.localId
}

export async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return r.json()
}

// ---------- Gemini (domande libere) ----------
export async function gemini(question, context) {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('Le domande libere non sono attive (manca la chiave di Gemini).')
  const model = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest'
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text:
              'Sei l’assistente di un’app per collezionisti di carte Pokémon e Magic. Rispondi in italiano semplice, in massimo 5 frasi, ' +
              'usando SOLO i dati della collezione che ti vengono dati (prezzi in euro, da Cardmarket). Rispondi alla domanda: non ripetere il valore totale se non te lo chiedono. ' +
              'Per cosa comprare usa SOLO consigli_acquisto_oracolo, dicendo che è una stima; per cosa vendere usa doppie_vendibili. Scrivi i prezzi come 12,50 €. Se i dati non bastano, dillo. ' +
              'Non inventare prezzi. Metti in **grassetto** i numeri importanti. Niente elenchi lunghi né emoji.',
          },
        ],
      },
      contents: [{ role: 'user', parts: [{ text: `Domanda: ${question}\n\nDati della collezione (JSON):\n${JSON.stringify(context).slice(0, 12000)}` }] }],
      generationConfig: { maxOutputTokens: 500, temperature: 0.3 },
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(r.status === 429 ? 'Gemini oggi ha già risposto a tante domande: riprova domani.' : 'Gemini non ha risposto: riprova tra poco.')
  const text = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim()
  if (!text) throw new Error('Gemini non ha saputo rispondere.')
  return text
}
