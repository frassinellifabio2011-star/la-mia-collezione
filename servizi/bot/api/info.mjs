// Il nome del bot (per il pulsante "Apri il bot" nell'app) e se le domande libere sono attive
import { json, preflight, saCred, TOKEN } from './_fb.mjs'

export const OPTIONS = preflight

export async function GET() {
  if (!TOKEN()) return json({ ok: false, error: 'Manca TELEGRAM_BOT_TOKEN' })
  const me = await fetch(`https://api.telegram.org/bot${TOKEN()}/getMe`).then((r) => r.json()).catch(() => ({}))
  // Telegram ci manda anche i tocchi sui pulsanti degli avvisi?
  const hook = await fetch(`https://api.telegram.org/bot${TOKEN()}/getWebhookInfo`).then((r) => r.json()).catch(() => ({}))
  const buttons = !!hook.result?.allowed_updates?.includes('callback_query')
  return json({ ok: !!me.ok, username: me.result?.username ?? null, ai: !!process.env.GEMINI_API_KEY, db: !!process.env.FIREBASE_SA, dbOk: !!saCred(), buttons })
}
