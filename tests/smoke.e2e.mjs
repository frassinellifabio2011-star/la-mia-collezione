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
// le conferme sono finestre dell'app: se ce n'è una aperta, premi il pulsante principale
const acceptAsk = async () => {
  const b = page.locator('.ask .ask-actions .btn:not(.ghost)')
  if (await b.waitFor({ timeout: 1500 }).then(() => true, () => false)) await b.click()
  await page.waitForTimeout(250)
}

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

const parte = (n) => page.click(`.sheet [role="tab"]:has-text("${n}")`) // scheda carta: Copie, Prezzo, Scopri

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

await step('Scorciatoia "Inserimento rapido" apre l’ultimo set', async () => {
  await go('/rapido')
  await page.waitForURL(/#\/set\//, { timeout: 8000 })
  await expectVisible('.quick-bar')
  await page.click('.quick-close')
})

await step('Prezzi a mano per le tue serie', async () => {
  await page.click('button[aria-label="Altre azioni"]')
  await page.click('.dmenu-item:has-text("Scrivi i prezzi a mano")')
  await page.locator('.price-input input').first().fill('2,50')
  await page.locator('.price-input input').nth(1).click()
  await page.waitForTimeout(1500) // il valore sale con un'animazione
  const val = await page.locator('.set-status .gold-text').textContent()
  if (!val?.includes('5,00')) throw new Error(`valore del set: ${val}`) // 2 copie della prima carta
  await page.click('.price-mode-bar button')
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

const binderSlots = (name) =>
  page.evaluate(
    (name) =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const q = r.result.transaction('binders').objectStore('binders').getAll()
          q.onsuccess = () => res(q.result.find((b) => b.name === name)?.slots ?? null)
        }
      }),
    name,
  )

await step('Raccoglitore a mano: aggiungo carte singole', async () => {
  await page.keyboard.press('Escape')
  await go('/raccoglitori')
  await page.click('button:has-text("Nuovo raccoglitore")')
  await page.fill('input[placeholder="es. Raccoglitore rosso"]', 'A mano')
  await page.click('button:has-text("A mano, carta per carta")')
  await page.click('button:has-text("Salva")')
  await page.waitForTimeout(600)
  await page.click('.binder-card:has-text("A mano")')
  await page.waitForTimeout(900)
  await page.click('button[aria-label="Sistema le carte a mano"]')
  await acceptAsk()
  await page.click('.binder-edit button:has-text("Aggiungi carte")')
  await expectVisible('.bpicker-card')
  for (const n of ['Tre', 'Uno', 'Quattro']) {
    await page.fill('.bpicker-head input', n)
    await page.locator('.bpicker-card:not(.inside)').first().click()
    await page.waitForTimeout(300)
  }
  await page.click('.bpicker-head button[aria-label="Chiudi"]')
  const slots = await binderSlots('A mano')
  if (slots?.length !== 3) throw new Error(`tasche: ${JSON.stringify(slots)}`)
})

await step('Raccoglitore a mano: sposto, scambio e sovrappongo', async () => {
  await page.waitForTimeout(800)
  const picks = page.locator('.bpage:not(.void) .bpick')
  await picks.nth(0).click() // carta in tasca 1
  await picks.nth(4).click() // tasca 5 vuota: spostata
  await page.waitForTimeout(400)
  let s = await binderSlots('A mano')
  if (s[0]?.length || s[4]?.length !== 1) throw new Error(`spostamento: ${JSON.stringify(s)}`)
  await page.locator('.bpage:not(.void) .bpick').nth(1).click() // tasca 2
  await page.locator('.bpage:not(.void) .bpick').nth(4).click() // scambio con tasca 5
  await page.waitForTimeout(400)
  const s2 = await binderSlots('A mano')
  if (s2[1][0] !== s[4][0] || s2[4][0] !== s[1][0]) throw new Error(`scambio: ${JSON.stringify(s2)}`)
  await page.locator('.bpage:not(.void) .bpick').nth(2).click() // tasca 3
  await page.click('.binder-edit button:has-text("Sovrapponi")')
  await page.locator('.bpage:not(.void) .bpick').nth(4).click()
  await page.waitForTimeout(500)
  const s3 = await binderSlots('A mano')
  if (s3[4]?.length !== 2) throw new Error(`sovrapposizione: ${JSON.stringify(s3)}`)
  await expectVisible('.bstack')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/raccoglitore-a-mano.png` })
  await page.click('.binder-edit button:has-text("Fatto")')
  await page.keyboard.press('Escape')
})

await step('Raccoglitore a mano: aggiungo un pezzo unico', async () => {
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const tx = r.result.transaction(['uniques'], 'readwrite')
          tx.objectStore('uniques').put({ key: 'unique:prova-album', kind: 'sketch', title: 'Sketch di prova', artist: 'Artista', value: 40, photos: [], createdAt: Date.now() })
          tx.oncomplete = res
        }
      }),
  )
  await go('/raccoglitori')
  await page.click('.binder-card:has-text("A mano")')
  await page.waitForTimeout(900)
  await page.click('button[aria-label="Sistema le carte a mano"]')
  await acceptAsk()
  await page.click('.binder-edit button:has-text("Aggiungi carte")')
  await page.click('.bpicker-tabs button:has-text("Pezzi unici")')
  await page.locator('.bpicker-card:has-text("Sketch"):not(.inside)').first().click()
  await page.waitForTimeout(400)
  await page.click('.bpicker-head button[aria-label="Chiudi"]')
  const slots = await binderSlots('A mano')
  if (!slots.flat().includes('unique:prova-album')) throw new Error(`il pezzo unico non è nel raccoglitore: ${JSON.stringify(slots)}`)
  await page.click('.binder-edit button:has-text("Fatto")')
  await page.keyboard.press('Escape')
  // la scheda del pezzo dice dove si trova
  await go('/unici')
  await page.click('.gallery-item:has-text("Sketch di prova")')
  await expectVisible('.binder-spot:has-text("A mano")')
  await page.keyboard.press('Escape')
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

await step('Carte in salita: nei Consigli e in Statistiche', async () => {
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          // storico realistico: da 5 a 12 € in 40 giorni (un prezzo al giorno)
          const points = Array.from({ length: 40 }, (_, i) => ({ d: new Date(Date.now() - (40 - i) * 864e5).toLocaleDateString('sv-SE'), p: Math.round((5 + (7 * i) / 39) * 100) / 100 }))
          const tx = r.result.transaction(['cards', 'owned', 'prices'], 'readwrite')
          tx.objectStore('cards').put({ key: 'pokemon:test-1', game: 'pokemon', setKey: 'pokemon:test', apiId: 'test-1', num: '1', idx: 0, name: 'Carta in salita', prices: { normal: 12 } })
          tx.objectStore('owned').put({ cardKey: 'pokemon:test-1', setKey: 'pokemon:test', game: 'pokemon', qty: { normal: 2 }, total: 2, updatedAt: Date.now() })
          tx.objectStore('prices').put({ key: 'pokemon:test-1', points })
          tx.oncomplete = res
        }
      }),
  )
  // non ha le medie delle vendite: il prezzo non è sicuro, quindi «aspetta» e non «vendi»
  await go('/consigli')
  await page.reload() // dati messi da fuori: la pagina non li vede da sola
  await expectVisible('section[aria-label="Aspetta"] .adv-row:has-text("Carta in salita"):has-text("in un mese, ma il prezzo non è sicuro")', 60000)
  await go('/statistiche')
  await expectVisible('#in-salita')
  await expectVisible('text=/buon momento per vend/')
})

await step('Profilo: tema Spazio e copie di sicurezza', async () => {
  await go('/profilo')
  await page.click('.tseg button:has-text("Spazio")')
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'dark') throw new Error('tema non applicato')
  await page.click('.tseg button:has-text("Auto")')
  await expectVisible('.safety')
})

await step('Copia di sicurezza e ripristino', async () => {
  // la copia del giorno parte 8 secondi dopo l'apertura
  await page.reload()
  await page.waitForTimeout(9500)
  await go('/profilo')
  await expectVisible('.safety > .lp-row b:has-text("Copia di")')
  const before = await owned()
  // rivendite e vendite: quella della copia torna con la data di adesso, quella nuova sparisce con la lapide
  const x = (what) =>
    page.evaluate(
      (what) =>
        new Promise((ok) => {
          const c = indexedDB.open('la-mia-collezione-copie')
          c.onsuccess = () => {
            const m = indexedDB.open('collefabione')
            m.onsuccess = () => {
              const t = m.result.transaction('meta', 'readwrite').objectStore('meta')
              if (what === 'leggi') {
                const out = {}
                for (const k of ['x:flip:vecchia', 'x:flip:nuova', 'tombstones']) t.get(k).onsuccess = (e) => (out[k] = e.target.result?.value)
                t.transaction.oncomplete = () => ok(out)
              } else if (what === 'togli') {
                t.delete('x:flip:vecchia')
                t.transaction.oncomplete = ok
              } else {
                t.put({ key: 'x:flip:nuova', value: { v: { id: 'nuova', name: 'Nuova', n: 1 }, at: 5 } })
                t.transaction.oncomplete = () => {
                  const st = c.result.transaction('copies', 'readwrite').objectStore('copies')
                  st.getAll().onsuccess = (e) => {
                    for (const r of e.target.result) {
                      const d = JSON.parse(r.data)
                      d.extras = [...(d.extras ?? []), { key: 'x:flip:vecchia', v: { id: 'vecchia', name: 'Vecchia', n: 1 }, at: 3 }]
                      st.put({ ...r, data: JSON.stringify(d) })
                    }
                  }
                  st.transaction.oncomplete = ok
                }
              }
            }
          }
        }),
      what,
    )
  await x('prepara')
  await page.reload() // la pagina tiene in memoria la copia letta prima
  await page.goto(setUrl)
  await page.waitForTimeout(800)
  await page.click('button[aria-label="Altre azioni"]')
  await page.click('.dmenu-item:has-text("Svuota la collezione")')
  await acceptAsk()
  await page.waitForTimeout(600)
  if ((await owned()) >= before) throw new Error('lo svuota non ha funzionato')
  await go('/profilo')
  // la copia del giorno è stata fatta all'apertura: torna il numero di carte scritto accanto
  // l'ultima copia è in vista, in cima alle copie di sicurezza
  const row = page.locator('.safety > .lp-row').first()
  const expected = Number((await row.locator('small').textContent()).match(/[\d.]+/)[0].replace(/\./g, ''))
  await row.locator('button:has-text("Ripristina")').click()
  await acceptAsk()
  await page.waitForTimeout(2000)
  if ((await owned()) !== expected) throw new Error(`dopo il ripristino ${await owned()} copie invece di ${expected}`)
  const e = await x('leggi')
  if (e['x:flip:vecchia']?.v.name !== 'Vecchia' || Date.now() - e['x:flip:vecchia'].at > 60000) throw new Error('la rivendita non è tornata, o con la data vecchia')
  if (e['x:flip:nuova'] || !e.tombstones['x:flip:nuova']) throw new Error('la rivendita nuova doveva sparire anche sugli altri dispositivi')
  await x('togli')
})

// tutte le altre schermate si aprono senza errori
for (const [hash, sel] of [
  ['/collezione', '.coll-hub'],
  ['/carte', '.cards-page'],
  ['/scambi', '.pg-head'],
  ['/liste', '.pg-head h1'],
  ['/spedizioni', '.pg-head'],
  ['/bilancia', '.pg-head'],
  ['/conviene', '.pg-head'],
  ['/statistiche', 'h1'],
  ['/oracolo', '.oracle-page'],
  ['/valore', '.value-page'],
  ['/futuro', '.fut-page'],
  ['/piano', '.pg-head h1'],
  ['/investimenti/occasioni', '.invest-page'],
  ['/vendi', '.sell-page'],
  ['/chiedi', '.ask-form'],
  ['/telegram', '.tg-page'],
  ['/fiera/lista', '.fair-list-page'],
  ['/temi', '.themes-page'],
  ['/nfc', '.nfc-page'],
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

await step('Chiedi alla collezione risponde senza internet', async () => {
  await go('/chiedi')
  await page.fill('.ask-form input', 'quanto vale la mia collezione')
  await page.press('.ask-form input', 'Enter')
  await expectVisible('text=La collezione oggi vale')
  for (const [q, re] of [
    ['cosa mi consigli di fare con le mie carte?', /Vendi le doppie|Guarda quelle salite|Completa|Niente di urgente/],
    ['cosa mi consigli di acquistare sigillato con un budget di 100€', /sigillati|Oracolo|consigli di acquisto/],
  ]) {
    await page.fill('.ask-form input', q)
    await page.press('.ask-form input', 'Enter')
    await page.waitForFunction((r) => new RegExp(r).test(document.querySelector('.ask-turn .ask-a')?.textContent ?? ''), re.source, { timeout: 5000 })
  }
  await noCrash()
})

await step('La ricerca trova anche le funzioni', async () => {
  await go('/cerca')
  await page.fill('.search-head input', 'spediz')
  await expectVisible('.place-row:has-text("Spedizioni")')
  await page.click('.place-row:has-text("Spedizioni")')
  await page.waitForURL(/#\/spedizioni/, { timeout: 5000 })
})

await step('Pezzi unici: sistemo una foto (ritaglio a forma di carta)', async () => {
  await page.goto(BASE + '#/unici/nuovo')
  await page.waitForSelector('.kind-picker')
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1200
    c.height = 800
    const x = c.getContext('2d')
    x.fillStyle = '#d9774a'
    x.fillRect(0, 0, 1200, 800)
    x.fillStyle = '#2f6f9a'
    x.fillRect(500, 300, 200, 200)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page.locator('input[type=file]').last().setInputFiles({ name: 'prova.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.click('.photo-thumb .thumb-open')
  await page.waitForSelector('.pe-img')
  await page.click('.pe-aspects button:has-text("Carta")')
  await page.locator('.pe-slider input').first().fill('5')
  await page.click('.pe-done')
  await page.waitForSelector('.photo-editor', { state: 'detached' })
  await page.waitForSelector('.photo-thumb img')
  const [w, h] = await page.evaluate(async () => {
    const img = document.querySelector('.photo-thumb img')
    await img.decode()
    return [img.naturalWidth, img.naturalHeight]
  })
  if (Math.abs(w / h - 63 / 88) > 0.01) throw new Error(`foto ${w}×${h}, non a forma di carta`)
})

await step('Etichette NFC: senza NFC propone di copiare l’indirizzo', async () => {
  await go('/nfc')
  await page.click('.nfc-chips button:has-text("Scorciatoie")')
  await page.click('.nfc-row2:has-text("Inserimento rapido") button:has-text("Scrivi")')
  await expectVisible('.nfc-writer:has-text("Scrittura diretta non disponibile")')
  await expectVisible('.nfc-writer button:has-text("Copia l’indirizzo")')
  await page.click('.nfc-writer button:has-text("Annulla")')
})

await step('Etichette NFC: lettore, conteggio degli usi e scatola', async () => {
  await go('/nfc')
  await page.click('.nfc-read')
  await expectVisible('.nfc-reader:has-text("Lettura non disponibile qui")')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  // un'etichetta scritta oggi apre la pagina con ?nfc=…: l'uso si conta e il segno sparisce
  await go('/liste?tab=desideri&nfc=via%3A%2Fliste%3Ftab%3Ddesideri')
  await page.waitForTimeout(1500)
  await page.waitForLoadState('load')
  if (page.url().includes('nfc=')) throw new Error('il segno nfc resta nell’indirizzo')
  if (!page.url().includes('tab=desideri')) throw new Error('si perde la pagina da aprire')
  const uses = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get('x:nfcuse:via:/liste?tab=desideri'); q.onsuccess = () => res(q.result?.value?.v?.n ?? 0) } }))
  if (uses !== 1) throw new Error('uso non contato: ' + uses)
  // una carta che hai, messa nella scatola
  const name = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['owned', 'cards']); t.objectStore('owned').getAll().onsuccess = (e) => { const o = e.target.result.find((x) => x.total > 0); t.objectStore('cards').get(o.cardKey).onsuccess = (e2) => res(e2.target.result.name) } } }))
  await go('/scatola/Scatola%20prova')
  await expectVisible('.empty-lp:has-text("Qui non c’è ancora niente")')
  await page.click('.bx-seg button:has-text("Metti carte qui")')
  await page.fill('.bx-put input', name)
  await page.locator('.bx-put .md-hit button:has-text("Metti qui")').first().click()
  await expectVisible('.bx-put .pg-sec:has-text("Messe ora")')
  await page.click('.bx-seg button:has-text("Cosa c’è dentro")')
  await expectVisible('.bx-card')
  await noCrash()
})

await step('Navigazione: ogni funzione nella sua scheda, niente elenco lungo', async () => {
  await page.goto(BASE + '#/collezione')
  await page.evaluate(() => localStorage.removeItem('menu-uso')) // le prove prima hanno aperto di tutto
  await expectVisible('.pg-sec-h h2:has-text("Organizza e scopri")')
  for (const t of ['Carte', 'Sigillati', 'Mazzi', 'Blu-ray', 'Unici']) await expectVisible(`.ch-kinds .chip:has-text("${t}")`)
  await expectVisible('.top-actions a[aria-label="Profilo e impostazioni"]')
  await expectVisible('.lp-row:has-text("Etichette NFC")')
  if (await page.locator('text=Tutte le funzioni').count()) throw new Error('è rimasto «Tutte le funzioni»')
  await page.click('.bottom-nav a:has-text("Mercato")')
  await expectVisible('h1:has-text("Mercato")')
  await expectVisible('.mk-fair a:has-text("Modalità fiera")')
  await expectVisible('.lp-row:has-text("Vendi le carte")')
  for (const t of ['Una carta', 'Un blocco', 'Un’asta', 'Uno scambio']) await expectVisible(`.offer-tools a:has-text("${t}")`)
  if (await page.locator('.lp-row:has-text("Oracolo")').count()) throw new Error('l’Oracolo è ancora nel Mercato')
  await page.click('.bottom-nav a:has-text("Valore")')
  await expectVisible('h1:has-text("Valore")')
  await expectVisible('a.lp-row[href="#/consigli"]')
  await page.click('.sm-group button:has-text("Decidere")')
  await expectVisible('.lp-row:has-text("Prova una strategia")')
  // fisso una voce in alto: ci resta anche ricaricando
  await page.click('.sm-choose')
  await page.click('button[aria-label="Fissa Radar dell’hype in alto"]')
  await expectVisible('.sm-pin.on')
  await page.click('.sm-sheet button:has-text("Fatto")')
  await page.waitForSelector('.sm-sheet', { state: 'detached' })
  await page.reload()
  await expectVisible('section[aria-label="Le tue"] .lp-row:has-text("Radar dell’hype")')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-valore.png`, fullPage: true })
  await expectVisible('.val-tile:has-text("Piano di")')
  await page.click('.bottom-nav button:has-text("Aggiungi"), .bottom-nav a:has-text("Aggiungi")')
  await expectVisible('.add-tile:has-text("Inserimento rapido")')
  if (await page.locator('.add-tile:has-text("Modalità fiera")').count()) throw new Error('la fiera è ancora nel +')
  await page.keyboard.press('Escape')
  await page.goto(BASE + '#/altro')
  await expectVisible('h2:has-text("Cosa vuoi fare?")')
  await expectVisible('.intent:has-text("Sono in fiera")')
  await page.fill('.search-head input', 'vendere')
  await expectVisible('.place-row:has-text("Vendi le carte") .place-tab:has-text("Mercato")')
  await noCrash()
})

await step('Riconoscimento nuovo: invito e impostazioni (senza scaricare)', async () => {
  await page.goto(BASE + '#/riconosci')
  await expectVisible('.dn-box:has-text("Riconoscimento nuovo")')
  await expectVisible('.dn-box button:has-text("Scarica")')
  await page.click('.dn-box button:has-text("No, grazie")')
  await expectVisible('.dn-line:has-text("Riconoscimento di prima")')
  await page.click('.dn-line')
  await expectVisible('h1:has-text("Riconoscimento")')
  await expectVisible('.rs-list:has-text("Impara dalle mie correzioni")')
  await expectVisible('h2:has-text("Foto imparate")')
  await noCrash()
})

await step('Ricerca: suggerisce il nome e capisce i filtri', async () => {
  const name = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['owned', 'cards']); t.objectStore('owned').getAll().onsuccess = (e) => { const o = e.target.result.find((x) => x.total > 0); t.objectStore('cards').get(o.cardKey).onsuccess = (e2) => res(e2.target.result.name) } } }))
  await go('/cerca')
  const w0 = name.split(' ')[0]
  const head = w0.slice(0, Math.max(2, Math.min(3, w0.length - 1)))
  await page.fill('.search-head input', head)
  await expectVisible('.sq-sug button')
  await page.locator('.sq-sug button').first().click()
  const v = await page.inputValue('.search-head input')
  if (v.trim().length <= head.length) throw new Error('il suggerimento non completa: ' + v)
  await page.fill('.search-head input', name + ' sotto 100000')
  await expectVisible('.sq-chips:has-text("sotto")')
  await expectVisible('.section:has-text("Nella tua collezione") .mini-card, p:has-text("Nessuna carta con questi filtri")')
  await page.click('.sq-chip')
  const after = await page.inputValue('.search-head input')
  if (after.includes('sotto')) throw new Error('il filtro non si toglie')
  await page.fill('.search-head input', 'doppie mi mancano')
  await expectVisible('.sq-chips:has-text("mi mancano")')
  await noCrash()
})

await step('Fiera: la lista preparata compare con le spunte', async () => {
  await page.evaluate(() =>
    localStorage.setItem('fair-list', JSON.stringify({ at: Date.now(), budget: 50, items: [{ key: 'pokemon:x-1', name: 'Carta da cercare', num: '1', setName: 'Prova', max: 4.5, why: 'chiude Prova', kind: 'chiude' }] })),
  )
  await go('/fiera')
  await expectVisible('.fl-sec:has-text("Carta da cercare")')
  await page.click('.fl-sec input[type=checkbox]')
  const done = await page.evaluate(() => JSON.parse(localStorage.getItem('fair-list')).items[0].done)
  if (!done) throw new Error('la spunta non è stata salvata')
})

await step('I set di Pokémon TCG Pocket vengono tolti', async () => {
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const tx = r.result.transaction(['sets', 'cards'], 'readwrite')
          tx.objectStore('sets').put({ key: 'pokemon:A1', game: 'pokemon', id: 'A1', name: 'Geni Supremi', total: 1, serieId: 'tcgp' })
          tx.objectStore('cards').put({ key: 'pokemon:A1-001', game: 'pokemon', setKey: 'pokemon:A1', apiId: 'A1-001', num: '001', idx: 0, name: 'Bulbasaur' })
          tx.objectStore('sets').put({ key: 'pokemon:vero1', game: 'pokemon', id: 'vero1', name: 'Set vero', total: 1, serieId: 'sv' })
          tx.oncomplete = res
        }
      }),
  )
  await page.reload()
  await page.waitForTimeout(5500)
  const left = await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const tx = r.result.transaction(['sets', 'cards'])
          const a = tx.objectStore('sets').get('pokemon:A1')
          const b = tx.objectStore('cards').get('pokemon:A1-001')
          const c = tx.objectStore('sets').get('pokemon:vero1')
          tx.oncomplete = () => res([!!a.result, !!b.result, !!c.result])
        }
      }),
  )
  if (left[0] || left[1]) throw new Error('il set Pocket è ancora lì')
  if (!left[2]) throw new Error('è sparito anche un set vero')
})

await step('Versione per PC: cruscotto, scheda agganciata, tabella', async () => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await go('/')
  await expectVisible('.pc-kpis .pc-kpi')
  await expectVisible('.side-add:has-text("Aggiungi carte")')
  await page.goto(setUrl)
  await page.waitForSelector('.set-grid-pc .sg-card', { timeout: 15000 })
  await page.locator('.set-grid-pc .sg-card').first().click()
  await expectVisible('.set-dock .sheet.docked')
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(400)
  if ((await page.locator('.sg-card.sel').count()) !== 1) throw new Error('la freccia non ha scelto la carta dopo')
  await go('/carte')
  await page.click('.pg-head button:has-text("Tabella")')
  await expectVisible('table.ct tbody tr')
  await page.locator('table.ct tbody tr').first().click()
  await expectVisible('.ct-split .sheet.docked')
  await page.locator('table.ct tbody input[type=checkbox]').first().click()
  await expectVisible('.ct-actions:has-text("1 scelte")')
  await page.evaluate(() => localStorage.setItem('cards-view', 'set'))
  await page.setViewportSize({ width: 390, height: 844 })
})

await step('Fiera senza rete: trova anche le carte che non hai', async () => {
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const tx = r.result.transaction(['sets', 'cards'], 'readwrite')
          tx.objectStore('sets').put({ key: 'pokemon:offline1', game: 'pokemon', id: 'offline1', name: 'Set offline', total: 1, loadedAt: Date.now() })
          tx.objectStore('cards').put({ key: 'pokemon:offline1-007', game: 'pokemon', setKey: 'pokemon:offline1', apiId: 'offline1-007', num: '007', idx: 0, name: 'Zygarde di prova', prices: { normal: 3 } })
          tx.oncomplete = res
        }
      }),
  )
  await go('/fiera')
  await expectVisible('.fair-prep-row')
  await ctx.setOffline(true)
  await page.fill('.fair-search input', 'zygarde')
  await page.click('.fair-search button')
  await expectVisible('text=Zygarde di prova')
  await ctx.setOffline(false)
})

await step('Mazzi: elenco e scelta del gioco', async () => {
  await go('/mazzi')
  await expectVisible('.pg-head h1')
  await expectVisible('.dk-seg')
  await page.locator('.dk-seg button:has-text("Magic")').click()
  await page.waitForTimeout(400)
  if (!page.url().includes('gioco=magic')) throw new Error('il gioco non cambia')
  await noCrash()
})

await step('I miei mazzi: incollo una lista, cambio le copie, esporto e stampo', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api.tcgdex.net/**', (r) => r.abort())
  await go('/mazzi')
  await expectVisible('.md-starts')
  await page.locator('.md-starts button', { hasText: 'Incolla lista' }).click()
  await page.locator('.md-paste input').fill('Prova e2e')
  await page.locator('.md-paste textarea').fill('Pokémon: 2\n2 Dreepy TWM 128\n\nTrainer: 4\n4 Ultra Ball MEG 131\n\nEnergy: 3\n3 Psychic Energy MEE 13')
  await page.locator('.md-paste .btn', { hasText: 'Crea il mazzo' }).click()
  await expectVisible('.md-sum')
  const n = async () => (await page.locator('.md-sum-top b').innerText()).trim()
  if ((await n()) !== '9') throw new Error('il mazzo dovrebbe avere 9 carte, ne ha ' + (await n()))
  await page.locator('button[aria-label="Una copia in più di Psychic Energy"]').click()
  await page.waitForTimeout(500)
  if ((await n()) !== '10') throw new Error('il + non aggiunge')
  if (!(await page.locator('.md-rules li.no', { hasText: 'Ne mancano 50' }).count())) throw new Error('manca la regola delle 60 carte')
  await page.locator('.md-actions .btn', { hasText: 'Esporta' }).click()
  await expectVisible('.md-text')
  const txt = await page.locator('.md-text').innerText()
  if (!txt.includes('2 Dreepy TWM 128') || !txt.includes('Total Cards: 10')) throw new Error('lista per TCG Live sbagliata: ' + txt)
  await page.locator('.md-export button[role="radio"]', { hasText: 'Torneo' }).click()
  await page.locator('.md-export input[placeholder="gg/mm/aaaa"]').fill('01/02/2010')
  await expectVisible('.md-div span.on:text("Masters")')
  await page.locator('.md-export .btn', { hasText: 'Stampa il foglio' }).click()
  await expectVisible('.print-sheet')
  if (!(await page.locator('.print-sheet td', { hasText: 'Dreepy' }).count())) throw new Error('il foglio non ha le carte')
  await go('/mazzi')
  await expectVisible('.dk-hero h2:text("Prova e2e")')
  await page.unroute('**/api.tcgdex.net/**')
  await noCrash()
})

await step('Stesso disegno e uguale per giocare: scheda carta e mazzo', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  // una carta Pokémon che hai e il mazzo di prova: costruisco un file «gemelle» finto attorno a loro
  await go('/')
  const info = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['cards', 'meta']); t.objectStore('cards').getAll().onsuccess = (e) => { const c = e.target.result.find((x) => x.key.startsWith('pokemon:') && x.apiId); t.objectStore('meta').getAll().onsuccess = (e3) => { const d = e3.target.result.filter((x) => String(x.key).startsWith('x:deck:')).map((x) => x.value?.v).find((v) => v && v.name === 'Prova e2e'); res({ key: c.key, setKey: c.setKey, apiId: c.apiId, deck: d?.id, ball: d?.cards?.find((x) => x.n === 'Ultra Ball')?.id }) } } } }))
  // senza rete il mazzo di prova non sa quale stampa è l'Ultra Ball: gliela diamo noi
  if (info.deck && !info.ball) {
    info.ball = 'me01-131'
    await page.evaluate((id) => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); const st = t.objectStore('meta'); st.get('x:deck:' + id).onsuccess = (e) => { const row = e.target.result; row.value.v.cards = row.value.v.cards.map((c) => (c.n === 'Ultra Ball' ? { ...c, id: 'me01-131' } : c)); row.value.v.at = Date.now(); st.put(row) }; t.oncomplete = ok } }), info.deck)
  }
  const cards = { [info.apiId]: [2, '', 3, 0, -1, ''], 'zz9-999': [0.5, '', 3, 0, -1, ''] }
  const plays = []
  if (info.ball) {
    cards[info.ball] = [0.5, 'I', 3, -1, 0, '']
    cards['zz8-213'] = [0.1, 'I', 3, -1, 0, '']
    plays.push([info.ball, 'zz8-213'])
  }
  const fake = { v: 1, updated: '2026-12-09', img: '', sets: { 'zz8': 'ZZA' }, cards, arts: [[info.apiId, 'zz9-999']], plays }
  await page.route('**/dati/gemelle/v1/gemelle.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fake) }))
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); t.objectStore('meta').delete('gemelle'); t.oncomplete = ok } }))
  // prima si ricarica (via i dati vecchi dalla memoria), poi si apre la carta: la ricarica chiuderebbe la scheda
  await page.reload()
  await page.goto(BASE + '#/set/' + encodeURIComponent(info.setKey) + '?carta=' + encodeURIComponent(info.key))
  await parte('Scopri')
  await expectVisible('.tw-box:has-text("Stesso disegno in altri set")')
  if ((await page.locator('.tw-row').count()) !== 2) throw new Error('dovrebbero esserci 2 versioni')
  await expectVisible('.tw-row .tw-p.low:has-text("la più economica")')
  if (info.deck && info.ball) {
    await page.goto(BASE + '#/mazzo/' + info.deck)
    await expectVisible('.md-swap:has-text("Uguale per giocare: ZZA 213")')
    await expectVisible('.md-save:has-text("Ti mancano")')
    await page.locator('.md-save .btn', { hasText: 'Usa tutte le economiche' }).click()
    await page.waitForTimeout(500)
    if (await page.locator('.md-swap').count()) throw new Error('il suggerimento resta dopo il cambio')
    if (!(await page.locator('.md-row', { hasText: 'ZZA 213' }).count())) throw new Error('la versione non è cambiata')
  } else console.log('   (mazzo di prova senza Ultra Ball con id: salto la parte del mazzo)')
  await page.unroute('**/dati/gemelle/v1/gemelle.json')
  await noCrash()
  await page.reload() // via i dati finti dalla memoria della pagina
})

await step('Oracolo: la pagina si apre', async () => {
  await go('/oracolo')
  await expectVisible('.pg-head h1')
  await noCrash()
})

await step('Oracolo: pagella dei consigli con il confronto col caso', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  const st = { on: true, prec: 0.8, base: 0.5, n: 500, tot: 1000 }
  const fake = { v: 3, updated: '2026-12-06', weeks: 148, cards: 1, pairs: 1, h: {}, band: {}, pagella: {}, setM: {}, buy: { thr: 0.65, weeks: 60, cls: { all: st } }, advice: { tot: 1000, given: 400, cls: { all: { aspetta: [156, 200, 0.48], compra: [148, 200, 0.56] }, sir: { aspetta: [84, 100, 0.64] }, doppia: { aspetta: [80, 100, 0.76] }, base: { compra: [148, 200, 0.56] } } } }
  const saved = await page.evaluate((m) => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); const s = t.objectStore('meta'); let old; s.get('oracle2').onsuccess = (e) => { old = e.target.result; s.put({ key: 'oracle2', value: { at: Date.now(), m } }) }; t.oncomplete = () => ok(old ?? null) } }), fake)
  await go('/oracolo')
  await page.reload()
  await expectVisible('.o2-duo b:has-text("78")')
  await expectVisible('.o2-score-box:has-text("40 carte su 100")')
  await expectVisible('.o2-score-box:has-text("Sulle rare doppie batte il caso di poco")')
  await page.locator('.o2-tg button', { hasText: 'Compra ora' }).click()
  await expectVisible('.o2-rw:has-text("Illustrazioni speciali"):has-text("qui non lo dice mai")')
  await page.evaluate((old) => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); const s = t.objectStore('meta'); old ? s.put(old) : s.delete('oracle2'); t.oncomplete = ok } }), saved)
  await noCrash()
  await page.reload()
})

await step('Oracolo: da comprare ora si apre', async () => {
  await go('/oracolo/compra')
  await expectVisible('.pg-head h1')
  await noCrash()
})

await step('Dove compare: pagina, filtri e carte fuori catalogo', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  // elenco finto: niente rete nelle prove
  const fake = {
    at: '2026-12-09',
    src: 'https://example.org',
    p: [{ dex: 43, name: 'Oddish', cards: [['gym2-126', 'Warp Point', 'Gym Challenge', '126', '', ''], ['', 'Koko', 'Koko Illustration Contest', 'Twitter', 'Jumbo', '']] }],
  }
  await page.route('**/dati/cameo/cameo.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fake) }))
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); t.objectStore('meta').delete('cameo'); t.oncomplete = ok } }))
  await go('/compare/43')
  await expectVisible('.cm-card')
  if (!(await page.locator('.cm-sum-h', { hasText: 'Ne hai 0 su 1' }).count())) throw new Error('conteggio sbagliato')
  await page.locator('.tseg button', { hasText: 'Le ho' }).click()
  await expectVisible('text=Non ne hai ancora nessuna')
  await page.locator('.cm-tick input').check()
  await go('/compare/43')
  if (!(await page.locator('.cm-tick input').isChecked())) throw new Error('la spunta fuori catalogo non resta')
  await noCrash()
})

await step('Carte giapponesi: Esplora, set e carta con prezzo', async () => {
  // catalogo finto: niente rete nelle prove
  const idx = { at: 1, jp: [[23599, 'Pokemon Card 151', 'SV2a', '2023-06-16', 2, 165]] }
  const cards = [[566544, 'Charizard ex', '201/165', 'Special Art Rare', 'Fire', { h: 225.57 }], [566346, 'Bulbasaur', '001/165', 'Common', 'Grass', { n: 0.21, r: 0.5 }]]
  await page.route('**/api.tcgdex.net/v2/*/series', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  await page.route('**/dati/oriente/idx.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(idx) }))
  await page.route('**/dati/oriente/jp/23599.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cards) }))
  await page.route('**/tcgplayer-cdn.tcgplayer.com/**', (r) => r.abort())
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); t.objectStore('meta').delete('setlist5:pokemon'); t.oncomplete = ok } }))
  await go('/esplora/pokemon')
  await page.locator('.explore-lang button', { hasText: 'Giapponesi' }).click()
  await page.locator('.set-row', { hasText: 'Pokemon Card 151' }).click()
  await page.waitForURL(/#\/set\//, { timeout: 8000 })
  await expectVisible('.check-row:has-text("Charizard ex")')
  await noCrash()
  await go('/esplora/pokemon')
  if (await page.locator('.set-row', { hasText: 'Pokemon Card 151' }).count()) throw new Error('il set giapponese compare tra gli occidentali')
  // la ricerca in tutti i set trova anche le giapponesi
  await page.route('**/dati/oriente/cerca.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ n: ['Charizard ex', 'Bulbasaur'], c: [[23599, 566544, 0, '201'], [23599, 566346, 1, '001']] }) }))
  await page.route('**/api.tcgdex.net/v2/*/cards?*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  await go('/cerca')
  await page.fill('.search-head input', 'Charizard')
  await expectVisible('text=Pokemon Card 151 · Giappone')
  await page.unroute('**/dati/oriente/cerca.json')
  await page.unroute('**/api.tcgdex.net/v2/*/cards?*')
  await page.unroute('**/api.tcgdex.net/v2/*/series')
  await page.unroute('**/dati/oriente/idx.json')
  await page.unroute('**/dati/oriente/jp/23599.json')
  await page.unroute('**/tcgplayer-cdn.tcgplayer.com/**')
})

await step('Solo collezione: niente euro nella Home e nel set', async () => {
  await go('/profilo')
  await page.locator('button[aria-labelledby="solo-l"]').click()
  await go('/')
  await expectVisible('.porthole-solo')
  if ((await page.locator('.porthole-read').innerText()).includes('€')) throw new Error('l’oblò mostra ancora il valore')
  if (setUrl) {
    await page.goto(setUrl)
    await page.waitForTimeout(800)
    if (await page.locator('.set-status-nums .gold-text').isVisible()) throw new Error('il set mostra ancora il valore')
  }
  await go('/')
  await page.locator('.porthole-solo').click()
  await expectVisible('.porthole-label:text("valore oggi")')
})

await step('Sigillati: desideri con avviso sotto il prezzo', async () => {
  const fake = { at: '2026-12-12', rows: [[805593, 'Journey Together Elite Trainer Box', 'Elite Trainer Boxes', 6006, 45, null, 44, null, 610930, 'sv09']] }
  await page.route('**/dati/cardmarket/sigillati.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fake) }))
  await page.route('**/tcgplayer-cdn.tcgplayer.com/**', (r) => r.abort())
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); t.objectStore('meta').delete('cm:sigillati.json'); t.oncomplete = ok } }))
  await page.reload()
  await go('/sigillati/nuovo?desiderio=1')
  await page.getByPlaceholder(/Set o prodotto/).fill('Journey Together Elite')
  await page.locator('.lp-row:has-text("Journey Together Elite Trainer Box")').first().click()
  await page.locator('.sealed-add input').first().fill('50')
  await page.getByRole('button', { name: 'Aggiungi ai desideri' }).click()
  await page.waitForTimeout(800)
  await expectVisible('.lp-row:has-text("Journey Together Elite Trainer Box")')
  const txt = await page.locator('.sealed-wish-price').first().innerText()
  if (!/sotto/.test(txt)) throw new Error(`stato del desiderio: ${txt}`)
  await page.unroute('**/dati/cardmarket/sigillati.json')
  await page.unroute('**/tcgplayer-cdn.tcgplayer.com/**')
})

await step('Valore: futuro della collezione e piano del mese', async () => {
  await go('/futuro')
  await expectVisible('.fut-three, .empty-state')
  if (await page.locator('.fut-three').count()) {
    await expectVisible('h2:has-text("Chi pesa di più")')
    await page.click('.chip:has-text("12 mesi")')
    await expectVisible('.fut-svg')
  }
  await go('/piano')
  await expectVisible('h2:has-text("Da vendere")')
  await expectVisible('h2:has-text("Da comprare")')
  await expectVisible('h2:has-text("Da tenere")')
  await go('/investimenti/occasioni')
  await expectVisible('.chip:has-text("Sigillati")')
  await noCrash()
})

await step('Per rivendere: soldi, acquisto, vendita e annullo', async () => {
  await go('/piano')
  await page.click('.flip-line:has-text("Da spendere")')
  await page.fill('.ask-input', '28,23')
  await acceptAsk()
  await expectVisible('.flip-big:has-text("28,23")')
  await page.click('.flip-actions .btn:has-text("Ho comprato")')
  await page.fill('.flip-form input >> nth=0', 'Eevee Skyridge 54, Eevee Aquapolis 75')
  await page.fill('.flip-form input >> nth=1', '8,77')
  await page.click('.flip-form .btn')
  await expectVisible('.flip-pocket:has-text("Eevee Aquapolis 75"):has-text("4,38")')
  await expectVisible('.flip-big:has-text("19,46")')
  await page.waitForTimeout(400)
  await page.click('.flip-pocket:has-text("Skyridge")')
  await acceptAsk()
  await page.locator('.ask-input').waitFor()
  await page.fill('.ask-input', '10')
  await acceptAsk()
  await expectVisible('.flip-line:has-text("1 di 20")')
  await expectVisible('.flip-big:has-text("24,46")') // più metà di 10
  await page.click('.flip-actions .btn:has-text("Ho venduto")')
  await page.fill('.flip-form input >> nth=0', 'Disney Cel')
  await page.fill('.flip-form input >> nth=1', '7')
  await page.fill('.flip-form input >> nth=2', '6')
  await page.click('.flip-form .btn')
  await expectVisible('.flip-line:has-text("7 di 20")')
  await page.waitForTimeout(400)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rivendere.png`, fullPage: true })
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('.flip-export')])
  if (!/^la-mia-collezione-rivendite-\d{4}-\d\d-\d\d\.csv$/.test(file.suggestedFilename())) throw new Error('nome del file: ' + file.suggestedFilename())
  if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/${file.suggestedFilename()}`)
  // vendita annullata: la carta torna in tasca e i soldi tornano com'erano
  await page.click('.flip-sold summary')
  await page.click('.flip-sold .flip-line:has-text("Skyridge")')
  await acceptAsk()
  await expectVisible('.flip-pocket:has-text("Skyridge")')
  await expectVisible('.flip-big:has-text("22,96")')
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); const s = t.objectStore('meta'); s.getAllKeys().onsuccess = (e) => e.target.result.filter((k) => /^x:(flip:|pref:flip)/.test(k)).forEach((k) => s.delete(k)); t.oncomplete = ok } }))
  await page.reload()
  await noCrash()
})

await step('Pagella dei tuoi acquisti: media, posti e affari', async () => {
  await go('/acquisti')
  await expectVisible('text=Ancora nessun acquisto segnato')
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const tx = r.result.transaction(['meta', 'cards'], 'readwrite')
          const put = (id, v) => tx.objectStore('meta').put({ key: 'x:acq:' + id, value: { v: { id, ...v }, at: Date.now() } })
          put('a1', { k: 'pokemon:acq-1', n: 1, p: 110, w: 'fiera', d: '2026-12-01', m: 100, l: 'IT' })
          put('a2', { k: 'pokemon:acq-2', n: 2, p: 18, w: 'cardmarket', d: '2026-11-20', m: 10, l: 'IT' })
          put('a3', { k: 'custom:acq-3', n: 1, p: 30, w: 'fiera', d: '2026-12-10', m: 20 })
          tx.objectStore('cards').put({ key: 'custom:acq-3', game: 'custom', setKey: 'custom:acq', num: '3', idx: 0, name: 'Carta pagata cara' })
          tx.oncomplete = res
        }
      }),
  )
  await page.reload()
  await expectVisible('.acq-big:has-text("+13%")')
  await expectVisible('.acq-where:has-text("Fiera"):has-text("+17%")')
  await expectVisible('.acq-row:has-text("Carta pagata cara"):has-text("+50%")')
  // via i dati di prova, per non disturbare le altre prove
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['meta', 'cards'], 'readwrite'); for (const id of ['a1', 'a2', 'a3']) t.objectStore('meta').delete('x:acq:' + id); t.objectStore('cards').delete('custom:acq-3'); t.oncomplete = ok } }))
  await page.reload()
})

await step('Radar dell\'hype e quanto offrire all\'asta', async () => {
  const fake = { at: Date.now(), giorno: '2026-12-13', specie: 568, titoli: 120, hot: [{ n: 'Mimikyu', last: 900, base: 300, r: 3, v: [3, 3, 4, 3, 5, 9, 12], news: 4, t: [{ title: 'Trailer del nuovo film', link: 'https://example.com', at: '2026-12-12' }] }] }
  await page.route('**/dati/hype/oggi.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fake) }))
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['meta', 'cards'], 'readwrite'); t.objectStore('meta').delete('hype:oggi'); t.objectStore('cards').put({ key: 'custom:asta-1', game: 'custom', setKey: 'custom:asta', num: '1', idx: 0, name: 'Carta da asta', manualPrice: 100 }); t.oncomplete = ok } }))
  await page.reload()
  await go('/hype')
  await expectVisible('.acq-big:has-text("Mimikyu")')
  await expectVisible('.hy-row:has-text("Mimikyu"):has-text("×3")')
  await go('/asta?card=' + encodeURIComponent('custom:asta-1'))
  await expectVisible('.auc-hero:has-text("95,00")') // 100 di mercato meno 5 di spedizione eBay
  await page.click('.auc-mode button:has-text("Per rivendere")')
  await expectVisible('.buy-answer:has-text("Prima guarda la più bassa")') // senza quel numero, nessun verdetto
  await page.fill('.low-field input[inputmode=decimal]', '20')
  await expectVisible('.buy-answer:has-text("Punta al massimo"):has-text("8,00")') // 65% di 20, meno 5 di spedizione
  await page.unroute('**/dati/hype/oggi.json')
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['meta', 'cards'], 'readwrite'); t.objectStore('meta').delete('hype:oggi'); t.objectStore('cards').delete('custom:asta-1'); t.oncomplete = ok } }))
  await page.reload()
})

await step('Obiettivo con piano: mesi, ritardo e piano del mese', async () => {
  await page.evaluate(() => new Promise((ok) => {
    const ym = (n) => { const d = new Date(); d.setDate(15); d.setMonth(d.getMonth() + n); return d.toLocaleDateString('sv-SE').slice(0, 7) }
    const r = indexedDB.open('collefabione')
    r.onsuccess = () => {
      const t = r.result.transaction(['meta', 'cards'], 'readwrite')
      t.objectStore('cards').put({ key: 'custom:goal-1', game: 'custom', setKey: 'custom:goal', num: '1', idx: 0, name: 'Carta obiettivo', manualPrice: 120 })
      t.objectStore('meta').put({ key: 'x:goal:t1', value: { v: { id: 't1', kind: 'card', name: 'Prendere la carta obiettivo', cardKey: 'custom:goal-1', deadline: ym(1), monthly: 40, made: 1 }, at: Date.now() } })
      t.oncomplete = ok
    }
  }))
  await page.reload()
  await go('/obiettivi')
  await page.click('.lp-row:has-text("Prendere la carta obiettivo")')
  await expectVisible('.goal-month:has-text("Carta obiettivo")')
  await expectVisible('.goal-prog:has-text("servono 60,00")') // 120 € in 2 mesi
  await go('/piano')
  await expectVisible('.goal-inplan:has-text("Sei indietro")', 15000)
  await go('/obiettivi/nuovo')
  await expectVisible('text=Cosa vuoi raggiungere')
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['meta', 'cards'], 'readwrite'); t.objectStore('meta').delete('x:goal:t1'); t.objectStore('cards').delete('custom:goal-1'); t.oncomplete = ok } }))
  await page.reload()
})

await step('Le tue regole: frase, prova sull’ultimo anno, accendi e spegni', async () => {
  const weeks = Array.from({ length: 110 }, (_, i) => new Date(Date.now() - (109 - i) * 7 * 86400000).toISOString().slice(0, 10))
  // una carta che a metà dell'ultimo anno cala del 40% e poi risale
  const usd = weeks.map((_, i) => (i >= 80 && i < 86 ? 12 : 20))
  const js = (b) => (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) })
  await page.route('**/dati/abbina/nomi.json', js({ at: '2026-12-15', n: { Provamon: ['zz1-1'] } }))
  await page.route('**/dati/storico/set/zz1.json', js({ d: weeks, r: { 1: 'Rare' }, c: { 1: usd }, v: 2 }))
  await go('/regole')
  await page.click('text=Crea una regola')
  await expectVisible('text=Scrivi il nome di un Pok')
  await page.fill('.rule-panel input', 'Provamon')
  await expectVisible('.rule-try:has-text("Sarebbe scattata")', 20000)
  await page.click('text=Guarda com')
  await expectVisible('.rule-n:has-text("la carta è poi salita")')
  await page.click('text=Cambia la regola')
  await page.click('text=Aggiungi una condizione')
  await page.click('.rule-panel .chip:has-text("Prezzo")')
  await expectVisible('.rule-sentence:has-text("meno di 30")')
  await page.click('text=Accendi la regola')
  await expectVisible('.rule-card:has-text("Provamon"):has-text("scende del 15%")')
  await page.click('.rule-card .sw')
  await expectVisible('.rule-card:has-text("Spenta")')
  await page.click('.rule-card .rule-open')
  await page.click('[aria-label="Togli la regola"]')
  await page.click('button:has-text("Togli"):not([aria-label])')
  await expectVisible('text=Scegli tu quando')
  await page.unroute('**/dati/abbina/nomi.json')
  await page.unroute('**/dati/storico/set/zz1.json')
})

await step('Prova una strategia: componi, risultato, carte, avviso', async () => {
  const weeks = Array.from({ length: 100 }, (_, i) => new Date(Date.now() - (99 - i) * 7 * 86400000).toISOString().slice(0, 10))
  const js = (b) => (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) })
  await page.route('**/dati/abbina/uscite.json', js({ at: '2026-12-15', u: { zz2: weeks[1] }, s: { zz2: 'Set di prova' } }))
  await page.route('**/dati/storico/set/zz2.json', js({ d: weeks, r: { 1: 'Illustration Rare', 2: 'Illustration Rare' }, c: { 1: weeks.map((_, i) => (i < 30 ? 20 : 40)), 2: weeks.map((_, i) => (i < 30 ? 20 : 15)) }, v: 2 }))
  await go('/strategie')
  await page.click('.lp-row:has-text("Aspetto due mesi")')
  await expectVisible('.strat-in:has-text("2 carte di 1 set")', 20000)
  await page.click('.rule-slot:has-text("un anno")')
  await page.click('.rule-panel .chip:has-text("6 mesi")')
  await expectVisible('.rule-sentence:has-text("6 mesi")')
  await page.click('text=Prova sul passato')
  await expectVisible('.strat-bars li:has-text("Set di prova"):has-text("+38%")')
  await page.click('text=Guarda le carte')
  await expectVisible('.lp-row:has-text("+100%")')
  await page.click('text=Avvisami quando')
  await expectVisible('button:has-text("Non avvisarmi più")')
  await page.click('text=Torna al risultato')
  await page.click('text=Cambia la strategia')
  await page.click('[aria-label="Togli la strategia"]')
  await page.click('button:has-text("Togli"):not([aria-label])')
  await expectVisible('text=Componi la tua')
  await page.unroute('**/dati/abbina/uscite.json')
  await page.unroute('**/dati/storico/set/zz2.json')
})

await step('Il tuo allenatore: pochi dati, poi le abitudini', async () => {
  await go('/allenatore')
  await expectVisible('text=Mi servono ancora un po')
  await page.evaluate(() => new Promise((ok) => {
    const r = indexedDB.open('collefabione')
    r.onsuccess = () => {
      const t = r.result.transaction('meta', 'readwrite')
      for (let i = 0; i < 10; i++) {
        const fiera = i < 5
        t.objectStore('meta').put({ key: 'x:acq:c' + i, value: { v: { id: 'c' + i, k: 'custom:coach-' + i, n: 1, p: fiera ? 12 : 9.5, w: fiera ? 'fiera' : 'cardmarket', d: '2026-12-01', m: 10 }, at: Date.now() } })
      }
      t.oncomplete = ok
    }
  }))
  await page.reload()
  await expectVisible('.coach-habit:has-text("Alle fiere paghi troppo"):has-text("+20%")')
  await expectVisible('.acq-hero:has-text("Alla prossima fiera")')
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'); for (let i = 0; i < 10; i++) t.objectStore('meta').delete('x:acq:c' + i); t.oncomplete = ok } }))
  await page.reload()
})

await step('Valuta un blocco: pagina vuota e modalità', async () => {
  await go('/blocco')
  await expectVisible('h1:has-text("Valuta un blocco")')
  if (!(await page.locator('.blk-done').isDisabled())) throw new Error('«Ho finito» attivo senza carte')
  await page.click('.auc-mode button:has-text("Una carta per foto")')
  await expectVisible('text=Fotografa le carte una alla volta')
})

await step('Prezzi sicuri e perché è cambiato il valore', async () => {
  await page.evaluate(() => new Promise((ok) => {
    const day = (n) => new Date(Date.now() - n * 86400000).toLocaleDateString('sv-SE')
    const r = indexedDB.open('collefabione')
    r.onsuccess = () => {
      const t = r.result.transaction(['meta', 'cards', 'owned', 'prices'], 'readwrite')
      const c = t.objectStore('cards'), o = t.objectStore('owned')
      c.put({ key: 'magic:fake-1', game: 'magic', setKey: 'magic:fake', apiId: 'fake-1', num: '1', idx: 0, name: 'Carta gonfiata', prices: { normal: 48 }, market: { avg1: 47, avg7: 40, avg30: 30 }, priceAt: Date.now() })
      c.put({ key: 'magic:fake-2', game: 'magic', setKey: 'magic:fake', apiId: 'fake-2', num: '2', idx: 1, name: 'Carta salita', prices: { normal: 30 }, priceAt: Date.now() })
      c.put({ key: 'magic:fake-3', game: 'magic', setKey: 'magic:fake', apiId: 'fake-3', num: '3', idx: 2, name: 'Carta nuova', prices: { normal: 15 }, priceAt: Date.now() })
      o.put({ cardKey: 'magic:fake-2', setKey: 'magic:fake', game: 'magic', qty: { normal: 1 }, total: 1, updatedAt: Date.now() })
      o.put({ cardKey: 'magic:fake-3', setKey: 'magic:fake', game: 'magic', qty: { normal: 1 }, total: 1, updatedAt: Date.now() })
      t.objectStore('prices').put({ key: 'magic:fake-2', points: [{ d: day(10), p: 20 }, { d: day(0), p: 30 }] })
      const m = t.objectStore('meta')
      m.put({ key: 'history', value: [{ d: day(8), v: 100, n: 1, t: 1 }, { d: day(0), v: 130, n: 2, t: 2 }] })
      m.put({ key: 'qtylogStart', value: day(30) })
      m.put({ key: 'qtylog', value: [{ d: day(1), k: 'magic:fake-3', delta: 1 }] })
      const all = o.getAll()
      all.onsuccess = () => { const q = {}; for (const x of all.result) if (x.total > 0) q[x.cardKey] = x.total; m.put({ key: 'qtylast', value: { d: day(0), q } }) }
      t.oncomplete = ok
    }
  }))
  await page.reload()
  await go('/perche-valore')
  await expectVisible('.vw-row:has-text("Carta nuova"):has-text("+15,00")')
  await expectVisible('.vw-row:has-text("Carta salita"):has-text("+10,00")')
  await go('/asta?card=' + encodeURIComponent('magic:fake-1'))
  await expectVisible('.coach-warn:has-text("non è sicuro")')
  await expectVisible('.auc-hero:has-text("25,00")') // vendite del mese 30 meno 5 di spedizione
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['meta', 'cards', 'owned', 'prices'], 'readwrite'); for (const k of ['magic:fake-1', 'magic:fake-2', 'magic:fake-3']) { t.objectStore('cards').delete(k); t.objectStore('owned').delete(k); t.objectStore('prices').delete(k) } for (const k of ['qtylog', 'qtylast', 'qtylogStart']) t.objectStore('meta').delete(k); t.oncomplete = ok } }))
  await page.reload()
})

await step('Acquisto scritto al bot: si conferma e finisce negli acquisti', async () => {
  const inbox = { arrayValue: { values: [{ mapValue: { fields: { id: { stringValue: 't:1' }, at: { integerValue: String(Date.now()) }, q: { stringValue: 'Zorbanix 7' }, buy: { mapValue: { fields: { p: { integerValue: '25' }, n: { integerValue: '2' }, w: { stringValue: 'fiera' } } } } } } }] } }
  let dropped = false
  await page.route('**/accounts:signUp**', (r) => r.fulfill({ json: { localId: 'prova', idToken: 'x', refreshToken: 'y', expiresIn: '3600' } }))
  await page.route('**/documents/users/**', (r) => r.fulfill({ json: { fields: { tg: { mapValue: { fields: { chat: { integerValue: '1' } } } }, ...(dropped ? {} : { tgIn: inbox }) } } }))
  await page.route('**/api/info', (r) => r.fulfill({ json: { ok: true, username: 'prova', ai: false } }))
  await page.route('**/api/foto**', (r) => { dropped = true; return r.fulfill({ json: { ok: true } }) })
  await page.route('**/api.tcgdex.net/v2/*/cards?name=**', (r) => r.fulfill({ json: [] }))
  await page.route('**/api.scryfall.com/cards/search**', (r) => r.fulfill({ status: 404, json: {} }))
  await page.evaluate(() => new Promise((ok) => { localStorage.setItem('cloudSession', JSON.stringify({ uid: 'prova', idToken: 'x', refreshToken: 'y', exp: Date.now() + 3600000 })); const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['cards', 'sets'], 'readwrite'); t.objectStore('sets').put({ key: 'magic:zzz', game: 'magic', id: 'zzz', name: 'Set di prova', total: 9 }); t.objectStore('cards').put({ key: 'magic:zzz-7', game: 'magic', setKey: 'magic:zzz', apiId: 'zzz-7', num: '7', idx: 0, name: 'Zorbanix', prices: { normal: 15 }, priceAt: Date.now() }); t.oncomplete = ok } }))
  await page.reload()
  await go('/telegram')
  await expectVisible('.tg-arr:has-text("Zorbanix"):has-text("25,00"):has-text("2 copie"):has-text("Fiera")', 15000)
  await page.click('.tg-arr button:has-text("Aggiungi")')
  await page.waitForSelector('.tg-arr', { state: 'detached', timeout: 10000 })
  const rec = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['meta', 'owned']); const a = t.objectStore('meta').getAll(), o = t.objectStore('owned').get('magic:zzz-7'); t.oncomplete = () => ok({ acq: a.result.filter((x) => String(x.key).startsWith('x:acq:')).map((x) => x.value.v).find((v) => v?.k === 'magic:zzz-7'), n: o.result?.total }) } }))
  if (rec.acq?.p !== 25 || rec.acq?.n !== 2 || rec.acq?.w !== 'fiera' || rec.n !== 2) throw new Error('acquisto non segnato: ' + JSON.stringify(rec))
  for (const u of ['**/accounts:signUp**', '**/documents/users/**', '**/api/info', '**/api/foto**', '**/api.tcgdex.net/v2/*/cards?name=**', '**/api.scryfall.com/cards/search**']) await page.unroute(u)
  await page.evaluate(() => new Promise((ok) => { localStorage.removeItem('cloudSession'); localStorage.removeItem('tg-linked'); const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['cards', 'sets', 'owned', 'meta'], 'readwrite'); t.objectStore('cards').delete('magic:zzz-7'); t.objectStore('owned').delete('magic:zzz-7'); t.objectStore('sets').delete('magic:zzz'); const m = t.objectStore('meta'); const a = m.getAll(); a.onsuccess = () => { for (const x of a.result) if (String(x.key).startsWith('x:acq:') && x.value?.v?.k === 'magic:zzz-7') m.delete(x.key) }; t.oncomplete = ok } }))
  await page.reload()
})

await step('Dati fermi: avviso in Home e date nel Profilo; voce Valore accesa', async () => {
  await page.evaluate(() => localStorage.setItem('stato-dati', JSON.stringify({ got: Date.now(), at: { prezzi: Date.now() - 6 * 86400000, hype: Date.now() } })))
  await go('/valore')
  await go('/')
  await expectVisible('.today-row:has-text("Prezzi delle tue carte: dati fermi da 6 giorni")')
  await page.click('.today-row a:has-text("dati fermi")')
  await expectVisible('#dati .lp-row:has-text("Prezzi delle tue carte"):has-text("6 giorni fa")')
  await page.evaluate(() => localStorage.removeItem('stato-dati'))
  await go('/allenatore')
  await expectVisible('.nav-item.active:has-text("Valore")')
})

await step('Prezzo italiano e inglese: scheda, lingua della copia e lingua principale', async () => {
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const tx = r.result.transaction(['cards', 'owned', 'sets'], 'readwrite')
          tx.objectStore('sets').put({ key: 'pokemon:zzl', game: 'pokemon', id: 'zzl', name: 'Set lingua', total: 1, loadedAt: Date.now() })
          tx.objectStore('cards').put({ key: 'pokemon:zzl-1', game: 'pokemon', setKey: 'pokemon:zzl', apiId: 'zzl-1', num: '1', idx: 0, name: 'Carta lingua', variants: ['normal'], prices: { normal: 10 }, priceAt: Date.now() })
          tx.objectStore('owned').put({ cardKey: 'pokemon:zzl-1', setKey: 'pokemon:zzl', game: 'pokemon', qty: { normal: 1 }, total: 1, updatedAt: Date.now() })
          tx.oncomplete = res
        }
      }),
  )
  const url = BASE + '#/set/' + encodeURIComponent('pokemon:zzl') + '?carta=' + encodeURIComponent('pokemon:zzl-1')
  await page.goto(url)
  await expectVisible('.price-box .big:has-text("6,40")')
  await parte('Prezzo')
  await expectVisible('.lang-tiles .on:has-text("6,40")')
  await expectVisible('.lang-tiles:has-text("10,00")')
  if (!(await page.locator('.lang-links a:has-text("Cerca in italiano")').getAttribute('href')).includes('language=5')) throw new Error('il link non cerca in italiano')
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/lingua.png' })
  await parte('Copie')
  await page.click('.lang-mark button:has-text("Inglese")')
  await expectVisible('.price-box .big:has-text("10,00")')
  if (await page.locator('.lang-mark').count()) throw new Error('la domanda sulla lingua resta')
  await go('/profilo')
  await page.click('.lang-set button:has-text("Inglese")')
  await page.waitForTimeout(1500)
  await page.goto(url)
  await parte('Prezzo')
  await expectVisible('.lang-tiles .on:has-text("10,00")')
  await page.evaluate(() => new Promise((ok) => { localStorage.removeItem('main-lang'); const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['cards', 'sets', 'owned'], 'readwrite'); t.objectStore('cards').delete('pokemon:zzl-1'); t.objectStore('owned').delete('pokemon:zzl-1'); t.objectStore('sets').delete('pokemon:zzl'); t.oncomplete = ok } }))
  await go('/')
  await page.reload()
})

await step('Ho visto questo prezzo: scrivi, vale subito, insegna, si toglie', async () => {
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const tx = r.result.transaction(['cards', 'owned', 'sets'], 'readwrite')
          tx.objectStore('sets').put({ key: 'pokemon:dpzz', game: 'pokemon', id: 'dpzz', name: 'Tesori di prova', total: 3, loadedAt: Date.now() })
          for (const [i, n] of ['Uno', 'Due', 'Tre'].entries()) {
            const id = `dpzz-9${i}`
            tx.objectStore('cards').put({ key: `pokemon:${id}`, game: 'pokemon', setKey: 'pokemon:dpzz', apiId: id, num: `9${i}`, idx: i, name: `Vecchia ${n}`, variants: ['normal', 'reverse'], prices: { normal: 2, reverse: 3 }, us: { normal: 30, reverse: 40 }, priceAt: Date.now(), priceV: 7 })
            tx.objectStore('owned').put({ cardKey: `pokemon:${id}`, setKey: 'pokemon:dpzz', game: 'pokemon', qty: { normal: 1 }, total: 1, updatedAt: Date.now() })
          }
          tx.oncomplete = res
        }
      }),
  )
  await go('/prezzi')
  await expectVisible('.chk-row:has-text("Vecchia Uno")')
  await expectVisible('.chk-bar:has-text("0 controllate")')
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/prezzi-controlla.png' })
  const url = (i) => BASE + '#/set/' + encodeURIComponent('pokemon:dpzz') + '?carta=' + encodeURIComponent(`pokemon:dpzz-9${i}`)
  await go('/')
  await page.goto(url(0))
  await parte('Prezzo')
  await expectVisible('.lang-tiles:has-text("19,50")') // 30 × 65%
  await expectVisible('.lang-warn')
  if (process.env.SHOTS) await page.locator('.seen-open').scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.SHOTS + '/prezzi-scheda.png' }))
  const write = async (lang, cond, price) => {
    await page.click('.seen-open')
    await expectVisible('.seen-form')
    await page.click(`.seen-form [aria-label="Lingua"] button:has-text("${lang}")`)
    await page.click(`.seen-form [aria-label="Condizione"] button:has-text("${cond}")`)
    await page.fill('.seen-price input', price)
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/prezzi-scrivi.png' })
    await page.click('.seen-form button:has-text("Salva")')
    await page.locator('.seen-form').waitFor({ state: 'detached', timeout: 5000 })
  }
  await write('Inglese', 'Near Mint', '40,00')
  await expectVisible('.lang-tiles:has-text("40,00")')
  await expectVisible('.seen-mark:has-text("visto oggi")')
  await expectVisible('.lang-tiles:has-text("stima corretta")')
  if (!(await page.locator('.sheet .lang-tiles').count())) throw new Error('la scheda della carta si è chiusa')
  await write('Italiano', 'Good', '7,5')
  await expectVisible('.seen-row:has-text("Good"):has-text("7,50")')
  if (process.env.SHOTS) await page.locator('.seen-list').scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.SHOTS + '/prezzi-dopo.png' }))
  // tre carte viste: la quarta stima cambia; con due no
  await go('/')
  await page.goto(url(1))
  await parte('Prezzo')
  await expectVisible('.lang-tiles:has-text("19,50")')
  await write('Inglese', 'Near Mint', '39')
  await go('/')
  await page.goto(url(2))
  await parte('Prezzo')
  await write('Inglese', 'Near Mint', '39')
  await go('/prezzi/imparato')
  await expectVisible('.lrn-row:has-text("Altre carte fino al 2010"):has-text("130%")')
  await expectVisible('.lrn-row:has-text("Expedition, Aquapolis e Skyridge")') // i prezzi già raccolti
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/prezzi-imparato.png' })
  // togli: torna la stima
  await go('/')
  await page.goto(url(0))
  await parte('Prezzo')
  await page.click('.seen-row:has-text("Inglese") .link-btn')
  await page.waitForTimeout(500)
  if (await page.locator('.seen-mark').count()) throw new Error('il prezzo tolto resta')
  // resta dopo aver chiuso e riaperto l'app
  await go('/')
  await page.reload()
  await page.waitForTimeout(700)
  await page.goto(url(1))
  await parte('Prezzo')
  await expectVisible('.lang-tiles:has-text("39,00")')
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['cards', 'sets', 'owned', 'meta'], 'readwrite'); for (const i of [0, 1, 2]) { t.objectStore('cards').delete(`pokemon:dpzz-9${i}`); t.objectStore('owned').delete(`pokemon:dpzz-9${i}`); for (const l of ['IT', 'EN']) for (const c of ['NM', 'GD']) t.objectStore('meta').delete(`x:seen:pokemon:dpzz-9${i}|normal|${l}|${c}`) } t.objectStore('sets').delete('pokemon:dpzz'); t.oncomplete = ok } }))
  await go('/')
  await page.reload()
})

await step('Prima edizione: senza un prezzo suo non conta e non si propone di venderla', async () => {
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const tx = r.result.transaction(['cards', 'owned', 'sets'], 'readwrite')
          const setKey = 'pokemon:neo4'
          tx.objectStore('sets').put({ key: setKey, game: 'pokemon', id: 'neo4', name: 'Prime di prova', total: 2, official: 105, loadedAt: Date.now(), cardsV: 99 })
          const key = 'pokemon:neo4-998'
          tx.objectStore('cards').put({ key, game: 'pokemon', setKey, apiId: 'neo4-998', num: '998', idx: 998, name: 'Primino', variants: ['holo'], prices: { holo: 100 }, us: { holo: 200 }, prints: [{ id: 'fe', label: '1ª edizione', tag: '1ª ed.', base: 'holo', price: 100 }], priceAt: Date.now(), priceV: 7 })
          tx.objectStore('owned').put({ cardKey: key, setKey, game: 'pokemon', qty: { holo: 2 }, prints: { fe: 1 }, total: 3, lots: [{ id: 'f1', variant: 'holo', n: 2, lang: 'IT', cond: 'NM', firstEd: true }], updatedAt: Date.now() })
          tx.oncomplete = res
        }
      }),
  )
  await page.reload()
  const shot = async (n) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/prima-${n}.png`, fullPage: true })
  await go('/vendi/nuovo')
  await page.fill('.sg-search input', 'primino')
  await expectVisible('.sg-pick:has-text("Primino")')
  await shot('vendi')
  if (/€/.test((await page.locator('.sg-pick:has-text("Primino")').allInnerTexts()).join(' '))) throw new Error('la prima edizione ha un prezzo')
  await go('/vendi')
  await page.waitForTimeout(800)
  if (await page.locator('.sell-r:has-text("Primino")').count()) throw new Error('propone di vendere la prima edizione senza prezzo')
  await go('/cerca')
  await page.fill('input >> nth=0', 'Primino')
  await page.click('button:has-text("Primino") >> nth=0')
  await expectVisible('.print-row:has-text("prezzo non disponibile")')
  await expectVisible('.lot:has-text("Prezzo della 1ª edizione non disponibile")')
  await expectVisible('.price-box:has-text("3 prime edizioni senza prezzo")')
  await page.locator('.price-box').scrollIntoViewIfNeeded()
  await shot('scheda')
  await page.screenshot({ path: `${process.env.SHOTS ?? '/tmp'}/prima-valore.png` })
  // scritto a mano, il prezzo conta
  await page.click('.lot button[aria-label="Modifica"]')
  await page.fill('.lot-editor input[placeholder="vuoto = non conta"]', '400')
  await page.click('.lot-editor .btn:has-text("Salva")')
  await expectVisible('.price-box:has-text("800,00"):has-text("una prima edizione senza prezzo")')
  await page.keyboard.press('Escape')
})
await step('Vendita in corso: scegli, prezzi e minimi, annuncio, offerta, due gruppi', async () => {
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('collefabione')
        r.onsuccess = () => {
          const tx = r.result.transaction(['cards', 'owned', 'sets'], 'readwrite')
          tx.objectStore('sets').put({ key: 'pokemon:svzz', game: 'pokemon', id: 'svzz', name: 'Vendite di prova', total: 90, official: 90, loadedAt: Date.now() })
          const put = (i, name, price, lots, n = 1) => {
            const key = `pokemon:svzz-0${i}`
            tx.objectStore('cards').put({ key, game: 'pokemon', setKey: 'pokemon:svzz', apiId: `svzz-0${i}`, num: `0${i}`, idx: i, name, variants: ['normal'], manualPrice: price, prices: { normal: price }, priceAt: Date.now(), priceV: 7 })
            tx.objectStore('owned').put({ cardKey: key, setKey: 'pokemon:svzz', game: 'pokemon', qty: { normal: n }, total: n, lots, updatedAt: Date.now() })
          }
          put(1, 'Provolone', 12, [{ id: 'l1', variant: 'normal', n: 1, lang: 'IT', cond: 'EX' }])
          put(2, 'Provetta', 15, [{ id: 'l2', variant: 'normal', n: 1, lang: 'EN', cond: 'NM' }])
          put(3, 'Provino', 10, undefined, 2)
          tx.oncomplete = res
        }
      }),
  )
  await page.reload() // le carte sono scritte fuori dall'app: senza ricaricare resta la copia in memoria di Dexie (3 secondi)
  const shot = async (n) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/vendita-${n}.png`, fullPage: true })
  await go('/vendi')
  await page.click('.sg-top .btn:has-text("Metti in vendita")')
  await page.fill('.sg-search input', 'prov prova')
  for (const n of ['Provolone', 'Provetta', 'Provino']) await page.click(`.sg-pick:has-text("${n}")`)
  await page.click('.btn:has-text("Scrivi un articolo")')
  await page.fill('.seen-form input >> nth=0', 'Stitch')
  await page.fill('.seen-form input >> nth=2', '3')
  await page.click('.seen-form .btn')
  await page.locator('.seen-form').waitFor({ state: 'detached', timeout: 5000 })
  await shot('scegli')
  await page.click('.sg-bar .btn:has-text("4 articoli")')
  await expectVisible('.sg-sum:has-text("40,00"):has-text("34,00"):has-text("32,00")')
  await shot('gruppo')
  // lingua e condizione che mancavano; poi un minimo scritto a mano, che resta anche se cambia il prezzo
  const item = (n) => page.locator(`.sg-item[aria-label="${n}"]`)
  await item('Provino').locator('.field:has-text("Lingua") select').selectOption('IT')
  await item('Provino').locator('.field:has-text("Condizione") select').selectOption('GD')
  await expectVisible('.sg-item[aria-label="Provino"]:has-text("italiano, Good")')
  await page.fill('[aria-label="Minimo di Provetta"]', '13')
  await page.press('[aria-label="Minimo di Provetta"]', 'Enter')
  await expectVisible('.sg-sum:has-text("33,00")')
  await page.fill('[aria-label="Prezzo di Provetta"]', '16')
  await page.press('[aria-label="Prezzo di Provetta"]', 'Enter')
  await expectVisible('.sg-sum:has-text("41,00"):has-text("33,00")')
  await page.fill('[aria-label="Prezzo di Provetta"]', '15')
  await page.press('[aria-label="Prezzo di Provetta"]', 'Enter')
  await page.fill('[aria-label="Minimo di Provetta"]', '')
  await page.press('[aria-label="Minimo di Provetta"]', 'Enter')
  await expectVisible('.sg-sum:has-text("40,00"):has-text("32,00")')
  // annuncio
  await page.click('.btn:has-text("Annuncio")')
  await expectVisible('.sg-text:has-text("Provolone, Vendite di prova 01/90, italiano, Excellent")')
  if (/minimo di|32|9,60/.test(await page.locator('.sg-text').innerText())) throw new Error('il minimo è finito nell’annuncio')
  await shot('annuncio')
  await page.click('.sg-chips .chip:has-text("Provetta")')
  await expectVisible('.sg-ad:has-text("Provetta – Vendite di prova 02/90, inglese, Near Mint")')
  await page.click('.pg-back')
  // offerte
  await page.click('.btn:has-text("Mi offrono")')
  await page.fill('.sg-offer input', '28')
  await expectVisible('.sg-verdict.rilancia:has-text("33,00")')
  await shot('offerta')
  await page.fill('.sg-offer input', '32')
  await expectVisible('.sg-verdict.accetta')
  await page.fill('.sg-offer input', '10')
  await expectVisible('.sg-verdict.rifiuta')
  await page.click('.sg-pick:has-text("Provetta")')
  await page.click('.sg-pick:has-text("Provolone")')
  await expectVisible('.sg-verdict.rilancia, .sg-verdict.accetta')
  // la stessa carta in un secondo gruppo: avviso
  await go('/vendi/nuovo')
  await page.fill('.sg-search input', 'provolone')
  await expectVisible('.sg-pick:has-text("Già in")')
  await page.click('.sg-pick:has-text("Provolone")')
  await page.click('.sg-bar .btn')
  await expectVisible('.sg-item .sg-warn:has-text("È anche in")')
  await go('/vendi')
  await expectVisible('.sg-card:has-text("minimo 32,00")')
  if ((await page.locator('.sg-card .sg-warn').count()) !== 2) throw new Error('avviso della carta promessa due volte')
  await expectVisible('.sell-r:has-text("Provino")')
  await shot('vendi')
  // dopo la chiusura le carte restano
  for (let i = 0; i < 2; i++) {
    await page.click('.sg-card')
    await page.click('.link-btn:has-text("Chiudi il gruppo")')
    await acceptAsk()
    await expectVisible('.sell-page')
    await page.waitForTimeout(400)
  }
  if (await page.locator('.sg-card').count()) throw new Error('il gruppo chiuso resta')
  await go('/vendi/nuovo')
  await expectVisible('.sg-pick:has-text("Provolone")')
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['cards', 'sets', 'owned'], 'readwrite'); for (const i of [1, 2, 3]) { t.objectStore('cards').delete(`pokemon:svzz-0${i}`); t.objectStore('owned').delete(`pokemon:svzz-0${i}`) } t.objectStore('sets').delete('pokemon:svzz'); t.oncomplete = ok } }))
  await go('/')
  await page.reload()
})

await step('Widget: dal Profilo, scarica e collega con la chiave', async () => {
  await go('/profilo')
  await page.click('a[href="#/widget"]')
  await expectVisible('.wdg-steps')
  const apk = await page.locator('.wdg-step a.btn').first().getAttribute('href')
  if (!apk.endsWith('/releases/download/widget/la-mia-collezione-widget.apk')) throw new Error('link di download sbagliato: ' + apk)
  const link = await page.locator('.wdg-step a.btn').nth(1).getAttribute('href')
  if (!/^intent:\/\/collega\?k=[0-9a-f]{48}#Intent;scheme=lmcwidget;package=it\.lamiacollezione\.widget;/.test(link)) throw new Error('collegamento sbagliato: ' + link)
  // la chiave resta la stessa se riapri la pagina
  await go('/widget')
  await expectVisible('.wdg-steps')
  if ((await page.locator('.wdg-step a.btn').nth(1).getAttribute('href')) !== link) throw new Error('la chiave cambia a ogni apertura')
  await noCrash()
})

await step('Backup su file: rivendite, prezzi visti e obiettivi escono e tornano', async () => {
  // meta(put, del): scrive e toglie record finti, poi restituisce tutti quelli "x:"
  const meta = (put = [], del = []) =>
    page.evaluate(
      ([put, del]) =>
        new Promise((ok, no) => {
          const r = indexedDB.open('collefabione')
          r.onsuccess = () => {
            const t = r.result.transaction('meta', 'readwrite')
            const m = t.objectStore('meta')
            put.forEach((x) => m.put(x))
            del.forEach((k) => m.delete(k))
            const q = m.getAll()
            t.oncomplete = () => (r.result.close(), ok(Object.fromEntries(q.result.filter((x) => x.key.startsWith('x:') || x.key === 'history').map((x) => [x.key, x.value]))))
            t.onerror = no
          }
        }),
      [put, del],
    )
  const mine = [
    { key: 'x:flip:prova', value: { v: { id: 'prova', name: 'Eevee di prova', n: 1, paid: 8.77, bought: '2026-12-01' }, at: 1000 } },
    { key: 'x:sale:prova', value: { v: { id: 'prova', name: 'Doppia di prova', got: 5, at: '2026-12-02' }, at: 1000 } },
    { key: 'x:seen:pokemon:zz-1|normal|IT|NM', value: { v: { k: 'pokemon:zz-1', v: 'normal', l: 'IT', c: 'NM', p: 12, s: 'annuncio', t: 1000 }, at: 1000 } },
    { key: 'x:strat:prova', value: { v: { prova: true }, at: 1000 } },
  ]
  const keys = mine.map((x) => x.key)
  await go('/')
  await meta([...mine, { key: 'history', value: [{ d: '2026-01-02', v: 77, n: 1, t: 1 }] }])
  const before = await owned()
  const openFile = async () => {
    await go('/profilo')
    await page.reload()
    await page.locator('.safety-more').click()
    await page.locator('button:has-text("Salva su file")').waitFor({ state: 'visible' })
  }
  const restore = async (text) => {
    await openFile()
    await page.locator('.safety-file input[type=file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) })
    await acceptAsk() // Sostituisci
    await expectVisible('text=Backup ripristinato')
  }
  await openFile()
  // come su un telefono che dice «posso condividere» e poi rifiuta; più una foto rovinata; e prima un salvataggio che fallisce
  await page.evaluate(() => {
    navigator.canShare = () => true
    navigator.share = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
    window.__url = URL.createObjectURL
    URL.createObjectURL = () => { throw new Error('memoria piena') }
    return new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction(['images', 'meta'], 'readwrite'); t.objectStore('images').put({ key: 'foto-rotta', blob: 'non è una foto' }); t.objectStore('images').put({ key: 'foto-buona', blob: new Blob(['ciao'], { type: 'image/webp' }) }); t.objectStore('meta').delete('lastBackup'); t.oncomplete = ok } })
  })
  const lastBackup = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { r.result.transaction('meta').objectStore('meta').get('lastBackup').onsuccess = (e) => ok(e.target.result?.value) } }))
  await page.click('button:has-text("Salva su file")')
  await expectVisible('.bk-msg.bad:has-text("Backup non riuscito: memoria piena")')
  if (await lastBackup()) throw new Error('segna il backup anche se il file non è uscito')
  await page.evaluate(() => (URL.createObjectURL = window.__url))
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Salva su file")')])
  const chunks = []
  for await (const c of await dl.createReadStream()) chunks.push(c)
  const text = Buffer.concat(chunks).toString()
  await expectVisible('.bk-msg:has-text("File pronto"):has-text("1 foto non si legge")')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/backup-file.png` })
  if (!(await lastBackup())) throw new Error('il backup riuscito non è segnato')
  if (JSON.parse(text).images.find((x) => x.key === 'foto-buona')?.data !== 'data:image/webp;base64,Y2lhbw==') throw new Error('la foto buona non è nel file')
  await page.click('button:has-text("Condividi il file")')
  await expectVisible('.bk-msg.bad:has-text("non riesce a condividere")')
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('images', 'readwrite'); t.objectStore('images').delete('foto-rotta'); t.oncomplete = ok } }))

  // persi tutti, e uno nuovo che nel file non c'è: con «Sostituisci» tornano i primi e il nuovo sparisce
  await meta([{ key: 'x:flip:dopo', value: { v: { id: 'dopo', name: 'Dopo', n: 1 }, at: 2000 } }, { key: 'history', value: [] }], keys)
  await restore(text)
  let now = await meta()
  for (const x of mine) if (JSON.stringify(now[x.key]?.v) !== JSON.stringify(x.value.v)) throw new Error('non è tornato: ' + x.key)
  if (now['x:flip:dopo']) throw new Error('è rimasta una rivendita che nel file non c’è')
  if (!now.history.some((p) => p.d === '2026-01-02' && p.v === 77)) throw new Error('lo storico del valore non è tornato')
  if ((await owned()) !== before) throw new Error('le copie sono cambiate')

  // file di prima, senza questi dati: si legge ancora e non tocca niente
  const old = JSON.parse(text)
  delete old.extras
  delete old.history
  await restore(JSON.stringify(old))
  await expectVisible('text=quelli che hai qui sono rimasti')
  now = await meta()
  if (keys.some((k) => !now[k])) throw new Error('il file vecchio ha cancellato dei dati')
  if ((await owned()) !== before) throw new Error('le copie sono cambiate con il file vecchio')
  await meta([], keys)
  await noCrash()
})

await step('Mi conviene?: copia, luogo, rivendita al 65% e prezzo ricordato', async () => {
  const seenKey = 'x:seen:pokemon:svzz-05|normal|EN|NM'
  const db = (del) =>
    page.evaluate(
      (del) =>
        new Promise((ok, no) => {
          const r = indexedDB.open('collefabione')
          r.onsuccess = () => {
            const t = r.result.transaction(['cards', 'sets', 'meta'], 'readwrite')
            const c = t.objectStore('cards')
            if (del) {
              c.delete('pokemon:svzz-05')
              c.delete('pokemon:neo4-997')
              t.objectStore('sets').delete('pokemon:svzz')
              for (const k of ['x:pref:resale', del]) t.objectStore('meta').delete(k)
            } else {
              const base = { game: 'pokemon', idx: 1, priceAt: Date.now(), priceV: 99 }
              t.objectStore('sets').put({ key: 'pokemon:svzz', game: 'pokemon', id: 'svzz', name: 'Set conviene', total: 1, loadedAt: Date.now() })
              c.put({ ...base, key: 'pokemon:svzz-05', setKey: 'pokemon:svzz', apiId: 'svzz-05', num: '05', name: 'Convenientix', variants: ['normal', 'reverse'], prices: { normal: 20, reverse: 40 } })
              c.put({ ...base, key: 'pokemon:neo4-997', setKey: 'pokemon:svzz', apiId: 'neo4-997', num: '997', name: 'Primissimo', variants: ['holo'], prices: { holo: 100 }, us: { holo: 200 } })
            }
            t.oncomplete = ok
            t.onerror = no
          }
        }),
      del,
    )
  const seen = () => page.evaluate((k) => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get(k); q.onsuccess = () => ok(q.result?.value.v.p) } }), seenKey)
  const chip = (t) => page.locator('.deal-page, .auc-page').getByRole('radio', { name: t, exact: true }).click()
  const says = (...xs) => expectVisible('.buy-answer' + xs.map((x) => `:has-text("${x}")`).join(''))
  await db()
  await page.reload()
  await go('/conviene?card=' + encodeURIComponent('pokemon:svzz-05'))
  await chip('Inglese')
  await page.getByLabel('Prezzo richiesto').fill('12')
  await says('Affare!', '13,05', '20,00', '15,89') // Vinted: 12 € diventano 15,89
  await chip('Light Played')
  await says('Caro', '12,00')
  await chip('Near Mint')
  await chip('Reverse')
  await says('Affare!', '40,00')
  await chip('Normale')
  await chip('Per rivendere')
  await says('Prima guarda la più bassa')
  await page.locator('.low-field input[inputmode=decimal]').fill('20')
  await says('Proponi di meno', '9,24', '13,00', '3,81')
  await chip('In fiera')
  await says('Sì, conviene', '13,00')
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/conviene-rivendi.png', fullPage: true })

  // la casella: accesa salva il prezzo visto, spenta lo toglie
  if ((await seen()) != null) throw new Error('prezzo salvato senza chiederlo')
  await page.locator('.low-keep input').check()
  await page.waitForTimeout(600)
  if ((await seen()) !== 20) throw new Error('prezzo non ricordato')
  await page.locator('.low-keep input').uncheck()
  await page.waitForTimeout(600)
  if ((await seen()) != null) throw new Error('prezzo non dimenticato')

  // la regola si cambia dal Profilo e vale anche per l'asta
  await go('/profilo')
  await page.getByRole('button', { name: 'Meno 5', exact: true }).click()
  await expectVisible('.resale-rule:has-text("60%")')
  if (process.env.SHOTS) await page.locator('.resale-rule').screenshot({ path: process.env.SHOTS + '/conviene-profilo.png' })
  await go('/asta?card=' + encodeURIComponent('pokemon:svzz-05'))
  await chip('Per rivendere')
  await page.locator('.low-field input[inputmode=decimal]').fill('20')
  await says('7,00') // 60% di 20, meno 5
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/conviene-asta.png', fullPage: true })

  // prima edizione: il prezzo della carta normale non si usa, e il prezzo visto non si può ricordare
  await go('/conviene?card=' + encodeURIComponent('pokemon:neo4-997'))
  await chip('Prima edizione')
  await says('Non so quanto vale')
  await expectVisible('.buy-trust:has-text("Prezzo sconosciuto")')
  await page.getByLabel('Quanto vale secondo te').pressSequentially('50')
  await page.getByLabel('Prezzo richiesto').fill('30')
  await says('Affare!', '50,00')
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/conviene-prima.png', fullPage: true })
  // con una seconda cosa senza valore è un lotto incompleto: niente verdetto
  await page.click('button:has-text("Voce libera")')
  await says('Manca il valore di una carta')
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/conviene-lotto.png', fullPage: true })
  await page.getByLabel('Quanto vale secondo te').last().fill('10')
  await says('Affare!', '60,00')
  await chip('Per rivendere')
  if (await page.locator('.low-keep').count()) throw new Error('la prima edizione non si può ricordare: cambierebbe il prezzo della carta normale')
  await db(seenKey)
  await page.reload()
  await noCrash()
})

await step('Mercato: Quanto offro? e la fila della vendita', async () => {
  const ship = (put) =>
    page.evaluate((put) => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('shipments', 'readwrite'); const o = t.objectStore('shipments'); if (put) o.put({ key: 'ship:fila', direction: 'out', title: 'Pacco della fila', amount: 1234, status: 0, createdAt: Date.now(), updatedAt: Date.now() }); else o.delete('ship:fila'); t.oncomplete = ok } }), put)
  await go('/scambi')
  await expectVisible('.offer-tools')
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/mercato.png', fullPage: true })
  await page.click('.offer-tools a:has-text("Un’asta")')
  await expectVisible('text=Per quale carta è l’asta?')
  await expectVisible('.item-picker input')
  await ship(true)
  await page.reload()
  await go('/vendi')
  await expectVisible('.sell-steps a.on:has-text("Da spedire")')
  await expectVisible('.sell-steps a:has-text("In arrivo"):has-text("1.234,00")')
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/vendi-fila.png' })
  await page.click('.sell-steps a:has-text("Da spedire")')
  await expectVisible('text=Pacco della fila')
  await ship(false)
  await page.reload()
  await noCrash()
})

await step('Scheda carta in tre parti: quello che scrivi resta, e «Metti in vendita» arriva già scelto', async () => {
  const db = (add) =>
    page.evaluate(
      (add) =>
        new Promise((ok) => {
          const r = indexedDB.open('collefabione')
          r.onsuccess = () => {
            const t = r.result.transaction(['cards', 'sets', 'owned'], 'readwrite')
            const key = 'pokemon:svww-01'
            if (add) {
              t.objectStore('sets').put({ key: 'pokemon:svww', game: 'pokemon', id: 'svww', name: 'Set in tre', total: 1, loadedAt: Date.now() })
              t.objectStore('cards').put({ key, game: 'pokemon', setKey: 'pokemon:svww', apiId: 'svww-01', num: '01', idx: 0, name: 'Trifoglino', artist: 'Mano di Prova', variants: ['normal'], prices: { normal: 12 }, priceAt: Date.now(), priceV: 99 })
              t.objectStore('owned').put({ cardKey: key, setKey: 'pokemon:svww', game: 'pokemon', qty: { normal: 1 }, total: 1, lots: [{ id: 'z', variant: 'normal', n: 1, lang: 'EN', cond: 'NM' }], updatedAt: Date.now() })
            } else {
              t.objectStore('sets').delete('pokemon:svww')
              t.objectStore('cards').delete(key)
              t.objectStore('owned').delete(key)
            }
            t.oncomplete = ok
          }
        }),
      add,
    )
  await db(true)
  const url = BASE + '#/set/' + encodeURIComponent('pokemon:svww') + '?carta=' + encodeURIComponent('pokemon:svww-01')
  await go('/')
  await page.reload()
  await page.goto(url)
  await expectVisible('.sheet .cv-price:has-text("12,00"):has-text("in inglese, Near Mint")') // la tua copia, non il prezzo italiano
  const shot = async (n) => {
    await page.waitForTimeout(700)
    const h = await page.locator('.sheet').evaluate((e) => [e.scrollHeight, e.clientHeight, e.scrollWidth - e.clientWidth])
    console.log(`   ${n}: ${(h[0] / 844).toFixed(1)} schermi`)
    if (h[2] > 1) throw new Error(`${n}: la scheda esce dallo schermo di ${h[2]} pixel`)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/scheda-${n}.png` })
  }
  await shot('copie')
  // scrivo e cambio parte senza uscire dal campo: resta salvato
  await page.fill('.sheet label:has-text("Pagata in totale") input', '7.5')
  await parte('Prezzo')
  await expectVisible('.sheet .lang-tiles')
  await shot('prezzo')
  await parte('Copie')
  if ((await page.inputValue('.sheet label:has-text("Pagata in totale") input')) !== '7.5') throw new Error('il prezzo pagato si è perso cambiando parte')
  await parte('Scopri')
  await expectVisible('.sheet .artist-link:has-text("Mano di Prova")')
  if (await page.locator('.cv-none').isVisible()) throw new Error('dice che non c’è niente, ma l’illustratore c’è')
  await shot('scopri')
  await page.click('.cv-img')
  await expectVisible('.card-view.zoom')
  await page.click('.cv-img')
  await page.click('.cv-quick .btn:has-text("Metti in vendita")')
  await expectVisible('.sg-pick[aria-pressed="true"]:has-text("Trifoglino")')
  await expectVisible('.sg-bar:has-text("1 articolo")')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(BASE + '#/cerca')
  await page.fill('.search-head input', 'Trifoglino')
  await page.click('button:has-text("Trifoglino") >> nth=0')
  await expectVisible('.sheet .cv-price')
  await page.waitForTimeout(600)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/scheda-pc.png` })
  await page.setViewportSize({ width: 390, height: 844 })
  await db(false)
  await go('/')
  await page.reload()
  await noCrash()
})

await step('Oggi: prima quello che scade, e «Ho spedito» con Annulla', async () => {
  const ships = (add) =>
    page.evaluate(
      (add) =>
        new Promise((ok) => {
          const r = indexedDB.open('collefabione')
          r.onsuccess = () => {
            const t = r.result.transaction('shipments', 'readwrite')
            const now = Date.now()
            const H = 3600000
            const s = (key, x) => ({ key: 'ship:oggi-' + key, title: 'Pacco ' + key, direction: 'out', status: 0, createdAt: now, updatedAt: now, statusAt: now, ...x })
            for (const x of [s('senza', { statusAt: now - 50 * H }), s('dopo', { by: now + 90 * H }), s('presto', { by: now + 3 * H }), s('scaduto', { by: now - 30 * H }), s('arriva', { direction: 'in', status: 1 })])
              add ? t.objectStore('shipments').put(x) : t.objectStore('shipments').delete(x.key)
            t.oncomplete = ok
          }
        }),
      add,
    )
  await ships(true)
  await go('/')
  await page.reload()
  await expectVisible('h1:text-is("Oggi")')
  await expectVisible('.bottom-nav .nav-item.active:has-text("Oggi")')
  await expectVisible('.today-row:has-text("Pacco scaduto")')
  await page.waitForTimeout(2500)
  if (process.env.SHOTS) {
    await page.screenshot({ path: `${process.env.SHOTS}/oggi.png` })
    await page.locator('.today').scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollBy(0, 330))
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${process.env.SHOTS}/oggi-sotto.png` })
  }
  const names = (await page.locator('.today-row b').allInnerTexts()).slice(0, 4).join()
  if (names !== 'Spedisci Pacco scaduto,Spedisci Pacco presto,Spedisci Pacco dopo,Spedisci Pacco senza') throw new Error('ordine sbagliato: ' + names)
  await expectVisible('.today-row.late:has-text("Pacco scaduto")')
  await expectVisible('.today-row.soon:has-text("Pacco presto")')
  await page.click('button[aria-label="Ho spedito Pacco scaduto"]')
  await page.locator('.today-row:has-text("Pacco scaduto")').waitFor({ state: 'detached', timeout: 5000 })
  await page.click('.toast button:has-text("Annulla")')
  await expectVisible('.today-row:has-text("Pacco scaduto")')
  await page.click('.today-row a:has-text("Pacco dopo")')
  await page.waitForURL(/#\/spedizioni\/ship/, { timeout: 5000 })
  await go('/')
  await page.click('.today-search')
  await expectVisible('.search-head input')
  await go('/')
  await page.click('.today-fair')
  await expectVisible('.fair-search input')
  await page.setViewportSize({ width: 1440, height: 900 })
  await go('/')
  await expectVisible('.today-row:has-text("Pacco presto")')
  await page.waitForTimeout(1200)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/oggi-pc.png` })
  await page.setViewportSize({ width: 390, height: 844 })
  await ships(false)
  await go('/')
  await page.reload()
  await noCrash()
})

await step('Venduta: le copie escono, incasso e spedizione, e con Annulla torna tutto com’era', async () => {
  const run = (what) =>
    page.evaluate(
      (what) =>
        new Promise((ok, no) => {
          const r = indexedDB.open('collefabione')
          r.onsuccess = () => {
            const t = r.result.transaction(['cards', 'sets', 'owned', 'meta', 'shipments'], 'readwrite')
            const s = (n) => t.objectStore(n)
            const keys = ['pokemon:svyy-01', 'pokemon:svyy-02']
            let out
            if (what === 'metti') {
              s('sets').put({ key: 'pokemon:svyy', game: 'pokemon', id: 'svyy', name: 'Set venduto', total: 2, loadedAt: Date.now() })
              keys.forEach((key, i) => s('cards').put({ key, game: 'pokemon', setKey: 'pokemon:svyy', apiId: key.slice(8), num: '0' + (i + 1), idx: i, name: ['Vendolino', 'Restolino'][i], variants: ['normal'], prices: { normal: [20, 10][i] }, priceAt: Date.now(), priceV: 99 }))
              s('owned').put({ cardKey: keys[0], setKey: 'pokemon:svyy', game: 'pokemon', qty: { normal: 3 }, total: 3, paid: 9, lots: [{ id: 'a', variant: 'normal', n: 1, lang: 'EN', cond: 'EX', location: 'Rosso' }], updatedAt: 5 })
              s('owned').put({ cardKey: keys[1], setKey: 'pokemon:svyy', game: 'pokemon', qty: { normal: 1 }, total: 1, updatedAt: 5 })
              s('meta').put({ key: 'x:flip:prova', value: { v: { id: 'prova', name: 'Vendolino', n: 1, paid: 3, bought: '2026-12-01', boughtTs: 1 }, at: 1 } })
              s('meta').put({ key: 'x:sell:prova', value: { at: 1, v: { id: 'prova', at: Date.now(), items: [
                { id: 'i1', k: keys[0], copy: 'normal|EN|EX|||', v: 'normal', l: 'EN', c: 'EX', name: 'Vendolino', sub: 'Set venduto 01', n: 1, price: 15, min: 12 },
                { id: 'i2', name: 'Stitch', n: 2, price: 2.5, min: 2 },
                { id: 'i3', k: keys[1], copy: 'normal|||||', v: 'normal', name: 'Restolino', sub: 'Set venduto 02', n: 1, price: 10, min: 8 },
              ] } } })
            } else if (what === 'togli') {
              keys.forEach((k) => (s('cards').delete(k), s('owned').delete(k)))
              s('sets').delete('pokemon:svyy')
              for (const k of ['x:flip:prova', 'x:sell:prova']) s('meta').delete(k)
            } else {
              out = {}
              keys.forEach((k) => (s('owned').get(k).onsuccess = (e) => (out[k] = { ...e.target.result, updatedAt: 0 })))
              s('meta').getAll().onsuccess = (e) => (out.meta = Object.fromEntries(e.target.result.filter((x) => /^x:(flip|sale|sell|sold):/.test(x.key)).map((x) => [x.key, x.value.v])))
              s('shipments').getAll().onsuccess = (e) => (out.ship = e.target.result.filter((x) => /Vendolino/.test(x.title)))
            }
            t.oncomplete = () => ok(out)
            t.onerror = no
          }
        }),
      what,
    )
  const shot = async (n) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/venduta-${n}.png`, fullPage: true })
  await run('metti')
  await page.reload()
  const before = await run('leggi')

  // dall'offerta: vendo solo i primi due articoli
  await go('/vendi/gruppo/prova/offerta')
  await page.fill('.sg-offer input', '16')
  await page.click('.sg-pick:has-text("Restolino")')
  await page.click('a:has-text("Venduta a 16,00")')
  await expectVisible('.sg-pick[aria-pressed="false"]:has-text("Restolino")')
  if ((await page.inputValue('.sg-offer input')) !== '16') throw new Error('l’offerta non è arrivata')
  await page.fill('input[type="datetime-local"]', '2099-01-04T10:10')
  if ((await page.locator('.buy-box select').inputValue()) !== 'i1') throw new Error('non ha riconosciuto la carta comprata per rivendere')
  await shot('segna')
  await page.click('.btn:has-text("Segna venduta a 16,00")')
  await expectVisible('.acq-hero:has-text("16,00"):has-text("Spedisci entro")')
  await expectVisible('.sg-sum:has-text("8,00"):has-text("4,80"):has-text("3,20")')
  await shot('fatta')
  const after = await run('leggi')
  const o = after['pokemon:svyy-01']
  if (o.total !== 2 || o.qty.normal !== 2 || o.lots.length || o.paid !== 6) throw new Error('è uscita la copia sbagliata: ' + JSON.stringify(o))
  if (after['pokemon:svyy-02'].total !== 1) throw new Error('è uscita una carta non venduta')
  if (after.meta['x:sell:prova'].items.map((x) => x.id).join() !== 'i3') throw new Error('nel gruppo doveva restare solo Restolino')
  if (after.meta['x:flip:prova'].got !== 12) throw new Error('la carta da rivendere non ha la sua parte: ' + after.meta['x:flip:prova'].got)
  const all = Object.entries(after.meta).filter(([k, x]) => /^x:(flip|sale)/.test(k) && !(k in before.meta && before.meta[k].got != null)).reduce((a, [, x]) => a + (x.got ?? 0), 0)
  if (Math.abs(all - 16) > 0.001) throw new Error('gli incassi non fanno 16: ' + all)
  if (after.ship.length !== 1 || after.ship[0].amount !== 16) throw new Error('spedizione sbagliata')

  await go('/vendi')
  await expectVisible('section[aria-label="Vendute"] .sg-card:has-text("Vendolino"):has-text("spedisci entro")')
  await shot('vendi')
  await page.click('section[aria-label="Vendute"] .sg-card:has-text("Vendolino")')
  await page.click('.btn:has-text("Ho spedito")')
  await expectVisible('a:has-text("aggiungi il codice")')

  // annullo: copie, dettagli, prezzo pagato, gruppo, rivendite e spedizioni come prima
  await page.click('.btn:has-text("Annulla la vendita")')
  await acceptAsk()
  await expectVisible('.sg-item[aria-label="Vendolino"]')
  const back = await run('leggi')
  const sort = (x) => ({ ...x, meta: Object.fromEntries(Object.entries(x.meta).sort().map(([k, v]) => [k, k === 'x:sell:prova' ? { ...v, items: [...v.items].sort((a, b) => a.id.localeCompare(b.id)) } : v])) })
  const flat = (x) => JSON.stringify(sort(x), (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v))
  if (flat(back) !== flat(before)) throw new Error('dopo Annulla non è tornato uguale: ' + flat(back).slice(0, 600))

  // una copia che non c'è più: non si può segnare, e non cambia niente
  await run('leggi')
  await go('/vendi/gruppo/prova/venduta')
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('collefabione'); r.onsuccess = () => { const t = r.result.transaction('owned', 'readwrite'); t.objectStore('owned').put({ cardKey: 'pokemon:svyy-02', setKey: 'pokemon:svyy', game: 'pokemon', qty: {}, total: 0, updatedAt: 6 }); t.oncomplete = ok } }))
  await page.reload()
  await page.fill('.sg-offer input', '20')
  await expectVisible('.sg-warn:has-text("Restolino")')
  if (await page.locator('.btn:has-text("Segna venduta")').isEnabled()) throw new Error('si può vendere una copia che non c’è')
  await run('togli')
  await go('/')
  await page.reload()
  await noCrash()
})

await step('Consigli: vendi, aspetta e compra con il perché; quelli nuovi si vedono in «Oggi»', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  const run = (what) =>
    page.evaluate(
      (what) =>
        new Promise((ok, no) => {
          const r = indexedDB.open('collefabione')
          r.onsuccess = () => {
            const t = r.result.transaction(['cards', 'sets', 'owned', 'meta', 'wishlist'], 'readwrite')
            const s = (n) => t.objectStore(n)
            const k = (i) => 'pokemon:zz2-' + i
            const meta = s('meta')
            const names = ['Calolino', 'Salitino', 'Traguardino', 'Desiderino', 'Soletto', 'Venditino']
            if (what === 'metti') {
              const d = Array.from({ length: 60 }, (_, i) => new Date(Date.now() - (59 - i) * 7 * 86400000).toISOString().slice(0, 10))
              const down = [-0.05, -0.12, -0.2, []]
              const up = [0.05, 0.12, 0.2, []]
              const flat = [0, 0, 0, []]
              s('sets').put({ key: 'pokemon:zz2', game: 'pokemon', id: 'zz2', name: 'Set dei consigli', total: 6, releaseDate: '2025-03-01', loadedAt: Date.now() })
              names.forEach((name, i) => s('cards').put({ key: k(i + 1), game: 'pokemon', setKey: 'pokemon:zz2', apiId: 'zz2-' + (i + 1), num: String(i + 1), idx: i, name, rarity: 'Rara illustrazione speciale', variants: ['normal'], prices: { normal: 20 }, market: { trend: 20, avg1: 20, avg7: 20, avg30: 20 }, priceAt: Date.now(), priceV: 99 }))
              const own = (i, n, x) => s('owned').put({ cardKey: k(i), setKey: 'pokemon:zz2', game: 'pokemon', qty: { normal: n }, total: n, updatedAt: Date.now(), ...x })
              own(1, 2) // doppia in calo: vendi
              own(2, 2) // doppia in salita: aspetta
              own(3, 1, { inv: { at: '2026-01-01', target: 5 } }) // obiettivo superato
              own(5, 1) // una copia sola, in calo: nessun consiglio
              own(6, 2) // doppia in calo, ma già in vendita
              s('wishlist').put({ key: k(4), cardKey: k(4), setKey: 'pokemon:zz2', name: 'Desiderino', num: '4', setName: 'Set dei consigli', addedAt: 1, updatedAt: 1 })
              meta.put({ key: 'x:sell:cons', value: { at: 1, v: { id: 'cons', at: 1, items: [{ id: 'i', k: k(6), copy: 'normal|||||', v: 'normal', name: 'Venditino', n: 1, price: 15, min: 12 }] } } })
              const now = { at: Date.now() }
              meta.put({ key: 'oracle2', value: { ...now, m: { v: 3, updated: d[59], weeks: 148, cards: 1, pairs: 1, h: {}, band: {}, pagella: {}, setM: {}, buy: { thr: 0.65, weeks: 60, cls: { sir: { on: true, prec: 0.8, base: 0.5, n: 500, tot: 1000 }, all: { on: true, prec: 0.8, base: 0.5, n: 500, tot: 1000 } } }, advice: { tot: 1000, given: 400, cls: { all: {}, sir: { aspetta: [84, 100, 0.64], compra: [66, 100, 0.55] } } } } } })
              meta.put({ key: 'o2:zz2', value: { ...now, s: { v: 2, d, r: Object.fromEntries(names.map((_, i) => [i + 1, 'Special Illustration Rare'])), c: Object.fromEntries(names.map((_, i) => [i + 1, d.map(() => 20)])), f: { 1: down, 2: [...up, 0.8, 0], 3: flat, 4: down, 5: down, 6: down } } } })
              meta.put({ key: 'o2:compra', value: { ...now, b: { at: d[59], tot: 1, list: [['zz3-1', 'Comprino', 'Altro set', '', 0.8, 50, 0.5, 'Prezzo fermo da 3 mesi', 50]] } } })
            } else {
              names.forEach((_, i) => (s('cards').delete(k(i + 1)), s('owned').delete(k(i + 1)), s('wishlist').delete(k(i + 1))))
              s('sets').delete('pokemon:zz2')
              for (const x of ['x:sell:cons', 'oracle2', 'o2:zz2', 'o2:compra', 'x:pref:advice']) meta.delete(x)
            }
            meta.getAllKeys().onsuccess = (e) => e.target.result.filter((x) => /^(x:plan:|advice:)/.test(x)).forEach((x) => meta.delete(x))
            t.oncomplete = () => ok()
            t.onerror = no
          }
        }),
      what,
    )
  await go('/profilo')
  await run('metti')
  await go('/')
  await page.reload()
  // Traguardino ha già la sua riga: non si conta due volte
  await expectVisible('.today-row:has-text("Traguardino")', 20000)
  await expectVisible('.today-row a[href="#/consigli"]', 30000)
  const riga = await page.innerText('.today-row:has(a[href="#/consigli"])')
  if (!/4 consigli nuovi/.test(riga) || !/1 da vendere, 1 da comprare, 2 da aspettare/.test(riga)) throw new Error('riga di Oggi: ' + riga)
  await page.click('.today-row a[href="#/consigli"]')
  const c = (g, n) => `section[aria-label="${g}"] .adv-row:has-text("${n}")`
  await expectVisible(c('Vendi', 'Calolino') + ':has-text("hai una doppia"):has-text("84 volte su 100"):has-text("a caso 64")'.replace('hai', 'Hai'), 20000)
  await expectVisible(c('Vendi', 'Traguardino') + ':has-text("Ha superato i")')
  await expectVisible(c('Aspetta', 'Salitino') + ':has-text("Discreto")')
  await expectVisible(c('Aspetta', 'Desiderino') + ':has-text("Non comprarla adesso")')
  await expectVisible(c('Compra', 'Comprino') + ':has-text("80 su 100")')
  await page.waitForSelector('.adv-busy', { state: 'detached', timeout: 30000 })
  if ((await page.locator('.adv-row:has-text("Set dei consigli")').count()) !== 4) throw new Error('consigli di troppo: ' + (await page.locator('.adv-row b').allInnerTexts()).join(', '))
  await expectVisible('.adv-new')
  await page.waitForTimeout(900)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/consigli.png`, fullPage: true })
  await page.click(c('Vendi', 'Calolino'))
  await expectVisible('.sheet [role="tab"][aria-selected="true"]:has-text("Prezzo")')
  await page.reload()
  await expectVisible('.adv-row')
  await page.waitForSelector('.adv-busy', { state: 'detached', timeout: 30000 })
  if (await page.locator('.adv-new').count()) throw new Error('i consigli già visti sono ancora nuovi')
  await go('/')
  await expectVisible('.today-row:has-text("Traguardino")')
  if (await page.locator('.today-row a[href="#/consigli"]').count()) throw new Error('«Oggi» ripete consigli già visti')
  await go('/profilo')
  await run('togli')
  await go('/consigli')
  await page.reload()
  await page.waitForSelector('.adv-busy', { state: 'detached', timeout: 60000 })
  if (await page.locator('.adv-row:has-text("Set dei consigli")').count()) throw new Error('consigli su carte che non ci sono più')
  await noCrash()
})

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
