// Prova del riconoscimento nuovo nel browser (facoltativa, va lanciata a mano):
// DINO_DIR = cartella con model.onnx e impronte/v1/{carte.json,impronte.bin,info.json}; FOTO = foto di una carta; ATTESA = nome atteso
// I file di Hugging Face e del ramo "dati" vengono serviti dalla cartella, così la prova non dipende dalla rete per quelli.
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:4181/'
const DIR = process.env.DINO_DIR
const FOTO = process.env.FOTO
const ATTESA = process.env.ATTESA ?? ''
const b = await chromium.launch({ executablePath: process.env.CHROME })
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url().slice(0, 120)) })
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 300)) })
await ctx.route('https://huggingface.co/**', (r) => r.fulfill({ body: fs.readFileSync(path.join(DIR, 'model.onnx')), contentType: 'application/octet-stream' }))
await ctx.route('https://raw.githubusercontent.com/**/dati/impronte/v1/**', (r) => {
  const f = path.join(DIR, 'impronte/v1', r.request().url().split('/').pop())
  return r.fulfill({ body: fs.readFileSync(f) })
})
const t0 = Date.now()
await page.goto(BASE + '#/riconosci')
await page.locator('.dn-box button:has-text("Scarica")').click()
await page.locator('.dn-line:has-text("Riconoscimento nuovo attivo")').waitFor({ timeout: 120000 })
console.log('scaricato in', ((Date.now() - t0) / 1000).toFixed(1), 's')
const t1 = Date.now()
await page.locator('.recog-box input[type=file]').nth(1).setInputFiles(FOTO)
try {
  await page.locator('.recog-cand, .section-head h2:has-text("Nessuna")').first().waitFor({ timeout: 180000 })
} catch (e) {
  await page.screenshot({ path: process.env.SHOT ?? '/tmp/dino.png' })
  console.log('stato:', (await page.locator('.recog-box, .card-box').allInnerTexts()).join(' | ').replace(/\s+/g, ' ').slice(0, 400))
  console.log('ERRORI', errors)
  process.exit(1)
}
await page.waitForTimeout(500)
if (errors.length) console.log('ERRORI', errors)
console.log('pagina:', (await page.locator('main, #root').first().innerText()).replace(/\s+/g, ' ').slice(0, 600))
console.log('riconosciuta in', ((Date.now() - t1) / 1000).toFixed(1), 's')
const first = await page.locator('.recog-cand').first().innerText()
console.log('prima proposta:', first.replace(/\s+/g, ' ').slice(0, 160))
console.log('titolo:', await page.locator('.section-head h2').first().innerText())
await page.locator('.recog-cand').first().scrollIntoViewIfNeeded()
await page.screenshot({ path: process.env.SHOT ?? '/tmp/dino.png' })
if (errors.length) console.log('ERRORI', errors)
await b.close()
if (ATTESA && !first.includes(ATTESA)) {
  console.log('FALLITA: attesa', ATTESA)
  process.exit(1)
}
console.log('OK')
