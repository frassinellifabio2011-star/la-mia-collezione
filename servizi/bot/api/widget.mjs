// Dati per il widget della Home di Android (cartella android-widget): valore, andamento, avvisi e cose da fare.
// GET ?k=<chiave del widget>. La chiave la crea l'app (Profilo › Widget) e la passa al widget con un tocco:
// chi non ce l'ha non legge niente. Sola lettura.
import { db, json, preflight } from './_fb.mjs'

export const OPTIONS = preflight

const DAY = 86400000

export async function GET(request) {
  const k = new URL(request.url).searchParams.get('k') ?? ''
  if (!/^[0-9a-f]{48}$/.test(k)) return json({ error: 'Chiave non valida' }, 401)
  let doc
  try {
    const q = await db().collection('users').where('widget.key', '==', k).limit(1).get()
    doc = q.docs[0]
  } catch {
    return json({ error: 'Il servizio non risponde: riprova tra poco' }, 503)
  }
  if (!doc) return json({ error: 'Widget scollegato: collegalo di nuovo dal Profilo dell’app' }, 401)
  const u = doc.data()
  const w = u.wData ?? {}
  let snap
  try {
    snap = JSON.parse(u.askJson ?? 'null')
  } catch {
    snap = null
  }
  // appena collegato, prima della notte: il valore della fotografia mandata dall'app
  const v = w.v ?? snap?.total ?? null
  const n = w.n ?? (snap?.cards ?? []).reduce((a, c) => a + (c.n ?? 0), 0)
  let todo = []
  try {
    todo = JSON.parse(u.wTodo ?? '[]')
  } catch {
    todo = []
  }
  const now = Date.now()
  // le cose da fare del telefono: i giorni si contano adesso, così restano giusti anche se non apri l'app
  const tasks = todo.map((t) => ({ t: t.t.replace(/fermo da \d+ giorni/, `fermo da ${Math.max(1, Math.floor((now - t.at) / DAY))} giorni`), b: t.b, u: t.u, c: t.c }))
  const alerts = (w.alerts ?? []).map((a) => ({ t: a.t, b: a.b, u: a.u ? a.u.replace(/^https:\/\/[^#]+/, '') : null, c: a.tag === 'salita' || a.tag === 'obiettivo' ? 'gold' : 'red' }))
  return json({
    v,
    d: w.d ?? null,
    n,
    lg: w.lg ?? snap?.lg ?? null,
    spark: (w.hist ?? []).map((x) => x.v),
    at: w.at ?? snap?.at ?? null,
    items: [...alerts, ...tasks].slice(0, 3),
    count: alerts.length + tasks.length,
  })
}
