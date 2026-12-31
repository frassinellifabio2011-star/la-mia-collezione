// Il widget per la Home di Android: una piccola app separata (cartella android-widget) che chiede al bot
// valore e avvisi con una chiave segreta. Qui: la chiave, il collegamento e le cose da fare che conosce solo il telefono.
import { db } from '../db'
import { saveMyDoc } from './cloud'
import { isDone, daysSince } from './shipments'

const KEY = 'widget-key'
const AT = 'widget-at'

export const WIDGET_APK = 'https://github.com/frassinellifabio2011-star/la-mia-collezione/releases/download/widget/la-mia-collezione-widget.apk'

export const widgetKey = () => localStorage.getItem(KEY) ?? undefined
export const widgetLinkedAt = () => Number(localStorage.getItem(AT)) || undefined

/** Le cose da fare che il server non vede: spedizioni ferme o da preparare */
export interface WidgetTodo {
  t: string // titolo
  b: string // riga sotto
  u: string // pagina dell'app da aprire
  at: number // da quando (per contare i giorni sul widget)
  c: 'red' | 'gold' | 'grey'
}

export async function widgetTodo(): Promise<WidgetTodo[]> {
  const out: WidgetTodo[] = []
  for (const s of await db.shipments.toArray()) {
    if (isDone(s)) continue
    const since = s.statusAt ?? s.updatedAt
    const days = daysSince(since) ?? 0
    const who = s.platform ? ` da ${s.platform}` : ''
    if (s.direction === 'out' && s.status === 0 && (days >= 2 || (s.by && s.by - Date.now() < 36 * 3600000)))
      out.push({ t: `Da spedire: ${s.title}`, b: `${s.counterpart ? `Per ${s.counterpart}` : 'Vendita'}${who}`, u: `#/spedizioni/${encodeURIComponent(s.key)}`, at: since, c: 'red' })
    else if (s.direction === 'in' && days >= 5)
      out.push({ t: `${s.title}: fermo da ${days} giorni`, b: `Ordine${who} del ${new Date(s.createdAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}`, u: `#/spedizioni/${encodeURIComponent(s.key)}`, at: since, c: 'grey' })
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 3)
}

function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(24))
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** La chiave da passare al widget: quella già collegata, o una nuova preparata ora (salvata solo al collegamento) */
export function prepareKey() {
  const k = widgetKey() ?? localStorage.getItem('widget-pending') ?? newKey()
  if (!widgetKey()) localStorage.setItem('widget-pending', k)
  return k
}

/** Indirizzo che apre l'app del widget con la chiave (se non è installata, scarica il file) */
export const widgetIntent = (key: string) =>
  `intent://collega?k=${key}#Intent;scheme=lmcwidget;package=it.lamiacollezione.widget;S.browser_fallback_url=${encodeURIComponent(WIDGET_APK)};end`

/** Salva la chiave su Firebase con il riassunto della collezione: da qui il widget legge i dati */
export async function linkWidget(key: string) {
  await saveMyDoc({ widget: { key, at: Date.now() }, wTodo: JSON.stringify(await widgetTodo()) })
  localStorage.setItem(KEY, key)
  localStorage.setItem(AT, String(Date.now()))
  localStorage.removeItem('widget-pending')
  const { uploadAsk } = await import('./telegram')
  await uploadAsk(true)
}

/** Toglie la chiave: il widget smette di ricevere dati */
export async function unlinkWidget() {
  await saveMyDoc({ widget: null, wTodo: null })
  localStorage.removeItem(KEY)
  localStorage.removeItem(AT)
}
