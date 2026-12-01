// Prova automatica dell'app su un telefono simulato: gira prima di ogni pubblicazione
// (vedi .github/workflows/deploy.yml). Se qualcosa si rompe, l'app non va online.
//
// Uso: avvia "npx vite preview --port 4181" e poi "node tests/smoke.e2e.mjs"
// Variabili: BASE (indirizzo dell'app), CHROME (percorso di Chromium, facoltativo), SHOTS (cartella screenshot in caso di errore)
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:4181/'
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {})
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'it-IT' })
const page = await ctx.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(e.message))
page.on('dialog', (d) => d.accept())

let passed = 0
const failures = []
async function step(name, fn) {
  try {
    await fn()
    passed++
    console.log('OK  ', name)
  } catch (e) {
    failures.push(name)
    console.log('FAIL', name, '\n     ', String(e.message).split('\n')[0])
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fail-${failures.length}.png`, fullPage: true }).catch(() => {})
  }
}
const go = async (hash) => {
  await page.goto(BASE + '#' + hash)
  await page.waitForTimeout(700)
}
const expectVisible = async (sel, timeout = 8000) => page.locator(sel).first().waitFor({ state: 'visible', timeout })
const noCrash = async () => {
  if (await page.locator('text=Qualcosa è andato storto').count()) throw new Error('schermata di errore')
}
const owned = () =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const q = r.result.transaction('owned').objectStore('owned').getAll()
          q.onsuccess = () => res(q.result.reduce((a, o) => a + o.total, 0))
        }
      }),
  )

let setUrl = ''

await step('Home vuota si apre', async () => {
  await go('/')
  await expectVisible('.porthole')
  await expectVisible('.bottom-nav')
  await noCrash()
})

await step('Nuovo set personalizzato con cel a strati', async () => {
  await go('/nuovo-set')
  await page.fill('input[placeholder^="es. Cuphead"]', 'Serie di prova')
  await page.fill('textarea', '1 Uno\n2a Fondo\n2b Cel\n3 Tre\n4 Quattro')
  await page.locator('button.btn').first().click()
  await page.waitForURL(/#\/set\//, { timeout: 8000 })
  setUrl = page.url()
  await expectVisible('.check-row')
  if ((await page.locator('.check-row').count()) !== 5) throw new Error('le carte del set non sono 5')
})

await step('Aggiungo copie e l’anello del set si aggiorna', async () => {
  const adds = page.locator('.check-row .stepper button.add')
  for (let i = 0; i < 5; i++) await adds.nth(i).click()
  await adds.nth(0).click() // una doppia
  await page.waitForTimeout(800)
  if ((await owned()) !== 6) throw new Error(`copie attese 6, trovate ${await owned()}`)
  const pct = await page.locator('.set-ring text').textContent()
  if (!pct?.includes('100')) throw new Error(`anello: ${pct}`)
})

await step('Filtro "Mostra: Mancano"', async () => {
  await page.selectOption('.show-select select', 'missing')
  await page.waitForTimeout(300)
  if ((await page.locator('.check-row').count()) !== 0) throw new Error('dovrebbero mancare 0 carte')
  await page.selectOption('.show-select select', 'all')
})

await step('Doppie: interruttore scambiabile', async () => {
  await go('/liste?tab=doppie')
  await expectVisible('.trade-switch')
  await page.locator('.trade-switch').first().click()
  await page.waitForTimeout(500)
  if (!(await page.locator('.mini-wrap.kept').count())) throw new Error('la carta non risulta "la tengo"')
})

await step('Raccoglitore con cel a strati', async () => {
  await go('/raccoglitori')
  await page.click('button:has-text("Nuovo raccoglitore")')
  await page.fill('input[placeholder="es. Raccoglitore rosso"]', 'Prova')
  await page.click('.binder-set-pick .chip:has-text("Serie di prova")')
  await page.check('label.check:has-text("Cel a strati") input')
  await page.click('button:has-text("Salva")')
  await page.waitForTimeout(600)
  await page.click('.binder-card')
  await page.waitForTimeout(1000)
  const next = page.locator('.book-nav button, button[aria-label*="avanti"], button[aria-label*="successiva"]').last()
  if (await next.count()) await next.click().catch(() => {})
  await page.waitForTimeout(1200)
  await expectVisible('.bstack')
})

await step('Blu-ray: aggiungo un film a mano', async () => {
  await go('/bluray/nuovo')
  await page.fill('input[placeholder="Titolo del film"]', 'Film di prova')
  await page.click('button:has-text("Aggiungi alla videoteca")')
  await page.waitForURL(/#\/bluray$/, { timeout: 8000 })
  await expectVisible('text=Film di prova')
})

await step('Archivio codici: il codice salvato si riconosce', async () => {
  await go('/bluray/nuovo')
  await page.fill('input[placeholder^="es. 80"]', '8012345678905')
  await page.fill('input[placeholder="Titolo del film"]', 'Film col codice')
  await page.click('button:has-text("Aggiungi alla videoteca")')
  await page.waitForURL(/#\/bluray$/, { timeout: 8000 })
  // riscansionandolo deve ricordarselo
  await page.waitForTimeout(800)
  await go('/bluray/nuovo?ean=8012345678905')
  await page.waitForTimeout(1500)
  // un secondo tentativo con la pagina ricaricata, per non bloccare la pubblicazione per un ritardo
  await expectVisible('.known-ean').catch(async () => {
    await page.reload()
    await expectVisible('.known-ean', 12000)
  })
})

await step('Profilo: tema Spazio e copie di sicurezza', async () => {
  await go('/profilo')
  await page.click('.theme-option.t-dark')
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'dark') throw new Error('tema non applicato')
  await page.click('.theme-option.t-auto')
  await expectVisible('.safety')
})

await step('Copia di sicurezza e ripristino', async () => {
  // la copia del giorno parte 8 secondi dopo l'apertura
  await page.reload()
  await page.waitForTimeout(9500)
  await go('/profilo')
  await expectVisible('.safety-list li')
  const before = await owned()
  await page.goto(setUrl)
  await page.waitForTimeout(800)
  await page.click('summary[aria-label="Altre azioni"]')
  await page.click('button:has-text("Svuota la collezione")')
  await page.waitForTimeout(600)
  if ((await owned()) !== 0) throw new Error('lo svuota non ha funzionato')
  await go('/profilo')
  await page.locator('.safety-list li button:has-text("Ripristina")').last().click()
  await page.waitForTimeout(2000)
  if ((await owned()) !== before) throw new Error(`dopo il ripristino ${await owned()} copie invece di ${before}`)
})

// tutte le altre schermate si aprono senza errori
for (const [hash, sel] of [
  ['/collezione', '.section-tabs'],
  ['/liste', '.tool-tiles'],
  ['/spedizioni', '.back-crumb'],
  ['/bilancia', '.back-crumb'],
  ['/conviene', '.back-crumb'],
  ['/statistiche', 'h1'],
  ['/cerca', 'input'],
  ['/fiera', 'h1, h2'],
  ['/esporta', 'h1'],
  ['/importa', 'h1'],
  ['/illustratori', 'h1'],
  ['/unici', 'h1'],
  ['/riconosci', '.recog-box'],
  ['/esplora/custom', 'h2'],
]) {
  await step(`Si apre ${hash}`, async () => {
    await go(hash)
    await expectVisible(sel)
    await noCrash()
  })
}

await step('Nessun errore JavaScript', async () => {
  const real = pageErrors.filter((m) => !/Failed to fetch|NetworkError|Load failed/i.test(m))
  if (real.length) throw new Error(real.join(' | '))
})

await browser.close()
console.log(`\n${passed} prove superate, ${failures.length} fallite`)
if (failures.length) {
  console.log('Fallite:', failures.join(', '))
  process.exit(1)
}
