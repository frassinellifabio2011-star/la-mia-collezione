// L'app scarica una foto mandata al bot (solo le sue) e poi la toglie dalla coda.
// GET ?id=<file_id>  → l'immagine;  POST {ids:[…]} → toglie quelle foto dalla coda
import { db, json, preflight, TOKEN, whoIs } from './_fb.mjs'

export const OPTIONS = preflight

export async function GET(request) {
  const uid = await whoIs(request)
  if (!uid) return json({ error: 'Accesso non valido' }, 401)
  const id = new URL(request.url).searchParams.get('id') ?? ''
  const doc = await db().collection('users').doc(uid).get()
  if (!(doc.get('tgIn') ?? []).some((x) => x.id === id)) return json({ error: 'Foto non trovata' }, 404)
  const f = await fetch(`https://api.telegram.org/bot${TOKEN()}/getFile?file_id=${encodeURIComponent(id)}`).then((r) => r.json())
  if (!f.ok) return json({ error: 'Foto non più disponibile su Telegram' }, 410)
  const img = await fetch(`https://api.telegram.org/file/bot${TOKEN()}/${f.result.file_path}`)
  return new Response(img.body, { headers: { 'Content-Type': img.headers.get('content-type') ?? 'image/jpeg', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } })
}

export async function POST(request) {
  const uid = await whoIs(request)
  if (!uid) return json({ error: 'Accesso non valido' }, 401)
  const { ids = [] } = await request.json().catch(() => ({}))
  const ref = db().collection('users').doc(uid)
  const doc = await ref.get()
  await ref.update({ tgIn: (doc.get('tgIn') ?? []).filter((x) => !ids.includes(x.id)) })
  return json({ ok: true })
}
