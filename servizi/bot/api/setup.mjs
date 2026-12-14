// Da aprire una volta dopo aver messo TELEGRAM_BOT_TOKEN: dice a Telegram dove mandare i messaggi del bot.
// Non fa danni se aperto di nuovo (rimette lo stesso indirizzo).
import { hookSecret, json, tg, TOKEN } from './_fb.mjs'

export async function GET(request) {
  if (!TOKEN()) return json({ ok: false, error: 'Manca TELEGRAM_BOT_TOKEN nelle impostazioni di Vercel' }, 500)
  const url = new URL('/api/telegram', request.url).toString()
  const r = await tg('setWebhook', { url, secret_token: hookSecret(), allowed_updates: ['message'], drop_pending_updates: true })
  await tg('setMyCommands', {
    commands: [
      { command: 'valore', description: 'Quanto vale la collezione' },
      { command: 'piu_care', description: 'Le 10 carte più care' },
      { command: 'stop', description: 'Scollega il bot dall’app' },
    ],
  })
  return json({ ok: !!r.ok, url, telegram: r.description })
}
