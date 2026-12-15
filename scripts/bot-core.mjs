// Copia askCore.ts e buyMsg.ts (src/lib) nel servizio del bot come JavaScript (servizi/bot/api/_core.mjs, _buy.mjs).
// Da rilanciare quando cambiano: node scripts/bot-core.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

for (const [from, to] of [['askCore.ts', '_core.mjs'], ['buyMsg.ts', '_buy.mjs']]) {
const src = await readFile(`src/lib/${from}`, 'utf8')
const js = stripTypeScriptTypes(src)
  .replace(/[\u0300-\u036f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) // accenti invisibili scritti come codici
  .replace(/^[ \t\u00a0]+$/gm, '') // righe lasciate vuote dai tipi tolti
  .replace(/([\w)]) {2,}(?=[,)=])/g, '$1') // spazi lasciati dai tipi tolti
  .replace(/\) +(\{|=>)/g, ') $1')
  .replace(/[ \t]+$/gm, '')
  .replace(/\n{3,}/g, '\n\n')
await writeFile(`servizi/bot/api/${to}`, `// FILE GENERATO da scripts/bot-core.mjs (src/lib/${from}): non modificarlo a mano\n` + js)
console.log(`servizi/bot/api/${to} aggiornato`)
}
