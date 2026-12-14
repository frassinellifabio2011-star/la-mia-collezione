// Domande libere dall'app (Chiedi alla collezione): solo per chi usa l'app, solo dopo il permesso dato nell'app.
// Non salva niente: passa la domanda e il riassunto a Gemini e restituisce la risposta.
import { gemini, json, preflight, whoIs } from './_fb.mjs'

export const OPTIONS = preflight

export async function POST(request) {
  const uid = await whoIs(request)
  if (!uid) return json({ error: 'Accesso non valido' }, 401)
  const body = await request.json().catch(() => ({}))
  const question = String(body.question ?? '').slice(0, 400).trim()
  if (!question) return json({ error: 'Domanda vuota' }, 400)
  try {
    return json({ text: await gemini(question, body.context ?? {}) })
  } catch (e) {
    return json({ error: e.message }, 502)
  }
}
