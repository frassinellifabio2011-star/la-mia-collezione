// Copia src/lib/askCore.ts nel servizio del bot come JavaScript (servizi/bot/api/_core.mjs).
// Da rilanciare quando cambia askCore.ts: node scripts/bot-core.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

const src = await readFile('src/lib/askCore.ts', 'utf8')
const js = stripTypeScriptTypes(src)
  .replace(/[\u0300-\u036f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) // accenti invisibili scritti come codici
  .replace(/^[ \t\u00a0]+$/gm, '') // righe lasciate vuote dai tipi tolti
  .replace(/([\w)]) {2,}(?=[,)=])/g, '$1') // spazi lasciati dai tipi tolti
  .replace(/\) +(\{|=>)/g, ') $1')
  .replace(/[ \t]+$/gm, '')
  .replace(/\n{3,}/g, '\n\n')
await writeFile('servizi/bot/api/_core.mjs', '// FILE GENERATO da scripts/bot-core.mjs (src/lib/askCore.ts): non modificarlo a mano\n' + js)
console.log('servizi/bot/api/_core.mjs aggiornato')
