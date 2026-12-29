import '@fontsource/michroma/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import './lib/update'
import { startAutoSync } from './sync/sync'
import { applyTheme } from './lib/theme'
import { applySolo } from './lib/solo'
import { startSeen } from './lib/seen'
import euroFont from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2?url'

// Michroma disegna € come uno zero e % come "o/o": questi due caratteri lo prendiamo da IBM Plex
document.fonts.add(new FontFace('Euro', `url(${euroFont})`, { unicodeRange: 'U+20AC, U+0025' }))

applyTheme()
applySolo()

startAutoSync()
// copia di sicurezza del giorno, quando l'app ha finito di aprirsi
setTimeout(() => import('./lib/safety').then((m) => m.dailyCopy()), 8000)
// prezzi di tutta la collezione aggiornati da soli, in sottofondo
import('./lib/autoPrices').then((m) => m.startAutoPrices())
// prezzi salvati ogni giorno da GitHub e carte da tenere d'occhio per gli avvisi
setTimeout(() => import('./lib/alerts').then((m) => m.cloudSync()), 12000)
// valore dei sigillati dal listino Cardmarket di stanotte
setTimeout(() => import('./lib/sealed').then((m) => m.refreshSealedValues()).catch(() => {}), 15000)
// temi, etichette NFC e lista fiera nel formato sincronizzato
import('./lib/extras').then((m) => m.migrateExtras()).catch(() => {})
// via i set di Pokémon TCG Pocket già scaricati (gioco solo digitale)
setTimeout(() => import('./lib/catalog').then((m) => m.removePocketSets()).catch(() => {}), 4000)

// i prezzi visti da te servono già al primo conto: si aspetta che siano letti (pochi millesimi), al massimo un secondo
Promise.race([startSeen().catch(() => undefined), new Promise((r) => setTimeout(r, 1000))]).then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
)
