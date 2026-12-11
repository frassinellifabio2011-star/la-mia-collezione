# La Mia Collezione

App personale per gestire la collezione di carte (Pokémon, Magic, Tomodachi Press e altri set personalizzati),
le sketch card e le alterazioni. È una PWA: si installa su telefono Android e PC Windows e funziona anche offline.

**Online:** https://frassinellifabio2011-star.github.io/la-mia-collezione/

## Comandi

```bash
npm install            # installa le dipendenze (solo la prima volta)
npm run dev            # versione di sviluppo: http://localhost:5173
npm test               # collaudo della sincronizzazione
npm run build          # crea la versione finale nella cartella dist/
npm run preview        # prova la versione finale: http://localhost:4173
node scripts/make-icons.mjs   # rigenera le icone da public/icon.svg
```

Ogni `git push` sul ramo `main` pubblica da solo la nuova versione su GitHub Pages.

## Organizzazione dell'app

- **Home**: cruscotto con valore e andamento, avvisi, azioni rapide, set in corso, ultime aggiunte
- **Collezione**: Carte (i tuoi set) · Blu-ray · Unici e sigillati
- **＋**: tutto ciò che si può aggiungere (inserimento rapido, foto, codice a barre, import, spedizione, modalità fiera…)
- **Scambi**: Mancolista · Doppie · Desideri · Spedizioni · Mi conviene?
- **Profilo**: statistiche, sincronizzazione Google Drive, backup, installazione, prezzi
- **Modalità fiera** (`/fiera`): controllo al volo di carte e Blu-ray in negozio

Identità grafica "Vetrina notturna": blu notte, verde acqua per le azioni, oro per i valori;
caratteri Fraunces (titoli e cifre) e Manrope (testi). Tema chiaro automatico.

## Come è fatta

- `src/db.ts`: database locale (IndexedDB tramite Dexie): set, carte, collezione, pezzi unici, desideri, foto
- `src/sources/`: da dove arrivano i dati (TCGdex per Pokémon in italiano, Scryfall per Magic; prezzi Cardmarket)
- `src/lib/`: logica (collezione, prezzi, ricerca, desideri, statistiche, backup)
- `src/sync/`: sincronizzazione con Google Drive
  - `merge.ts`: unione di due copie (vince la modifica più recente; le "lapidi" ricordano le cancellazioni)
  - `drive.ts`: accesso a Google e chiamate a Drive (cartella nascosta dell'app)
  - `sync.ts`: scarica → unisce → applica → ricarica, in automatico
- `src/components/`, `src/pages/`: interfaccia

## Sincronizzazione telefono ↔ PC: creare l'ID cliente Google (una volta sola, gratis)

L'app salva la collezione in una cartella **nascosta** del tuo Google Drive (`appDataFolder`): solo questa app
può leggerla, e l'app non vede né tocca gli altri tuoi file.

1. Vai su <https://console.cloud.google.com> con il tuo account Google e crea un **nuovo progetto**
   (es. "La Mia Collezione").
2. Menu ☰ → **API e servizi → Libreria** → cerca **Google Drive API** → **Abilita**.
3. Menu ☰ → **Google Auth Platform** (o "Schermata consenso OAuth") → **Inizia**:
   - Nome app: `La Mia Collezione`, email di assistenza: la tua
   - Pubblico: **Esterno**
   - Email di contatto: la tua → **Crea**
4. **Pubblico** → **Utenti di test** → **Aggiungi utenti** → il tuo indirizzo Gmail.
5. **Accesso ai dati** → **Aggiungi o rimuovi ambiti** → incolla
   `https://www.googleapis.com/auth/drive.appdata` → **Aggiorna** → **Salva**.
6. **Client** → **Crea client**:
   - Tipo di applicazione: **Applicazione web**
   - Origini JavaScript autorizzate:
     - `https://frassinellifabio2011-star.github.io`
     - `http://localhost:4173`
   - **Crea** e copia l'**ID client** (finisce con `.apps.googleusercontent.com`).
7. Nell'app: **Altro → Sincronizzazione** → incolla l'ID → **Collega Google Drive**.
   Ripeti il collegamento su ogni dispositivo con lo stesso account.

Note:
- L'ID cliente non è una password: può stare nel codice. Se lo si imposta in `VITE_GOOGLE_CLIENT_ID`
  al momento della build, non serve incollarlo sui dispositivi.
- Finché l'app Google resta in modalità "Test", Google chiede di ricollegarsi ogni tanto (un tocco su
  "Ricollegati"). Inoltre l'accesso dura un'ora per volta: quando scade, la sincronizzazione automatica
  si ferma finché non tocchi "Ricollegati" o "Sincronizza ora".

## Archivio condiviso dei codici Blu-ray (facoltativo)

Per far crescere l'archivio dei codici a barre insieme ad altri collezionisti serve un database Firebase gratuito:

1. Vai su https://console.firebase.google.com → **Aggiungi progetto** (es. `la-mia-collezione-codici`), senza Google Analytics.
2. **Build → Firestore Database → Crea database**, modalità produzione, posizione `eur3 (europe-west)`.
3. Nella scheda **Regole** incolla il contenuto del file `firestore.rules` di questo progetto e premi **Pubblica**.
4. **Impostazioni progetto (ingranaggio) → Le tue app → icona Web `</>`**: registra l'app (nessun hosting) e copia `projectId` e `apiKey`.
5. Scrivi i due valori in `src/lib/sharedEan.ts` (`PROJECT_ID` e `API_KEY`) e ripubblica. La `apiKey` web di Firebase non è segreta: le regole decidono cosa si può fare.

## Affari su eBay (facoltativo, gratis)

Ogni 3 ore GitHub cerca su eBay Italia le carte dei tuoi **Desideri**. Gli annunci che costano, spedizione
compresa, meno del tuo prezzo (o almeno il 25% meno del prezzo di mercato, se non hai messo un prezzo)
compaiono in **Desideri → Affari su eBay** e arrivano come notifica. Usa l'interfaccia ufficiale di eBay
(Browse API), gratuita fino a 5000 ricerche al giorno. Serve un account sviluppatore eBay:

1. Vai su https://developer.ebay.com → **Register** e crea l'account (eBay richiede 18 anni).
2. **Application Keysets** → dai un nome (es. `la-mia-collezione`) → nella colonna **Production** premi **Create a keyset**.
3. Accanto all'App ID apri **Notifications** → **Marketplace Account Deletion**: scrivi la tua email e **Save**, poi
   l'indirizzo e il *Verification token* del servizio `servizi/ebay-avvisi` (vedi sotto) e **Save**.
   Infine premi **Send Test Notification**.
   **Non attivare "Not persisting eBay data"**: l'app salva gli annunci trovati, quindi non sarebbe vero, e per
   una dichiarazione sbagliata eBay può bloccare l'account.
4. Copia **App ID (Client ID)** e **Cert ID (Client Secret)** della colonna **Production**.
5. Su GitHub: repository → **Settings → Secrets and variables → Actions → New repository secret**:
   - `EBAY_CLIENT_ID` = App ID
   - `EBAY_CLIENT_SECRET` = Cert ID
6. **Actions → Affari su eBay → Run workflow** per la prima ricerca. Poi va da solo.

eBay riserva ufficialmente la ricerca degli annunci (Buy API) ai partner approvati: se nel registro della prima
ricerca compare "non riuscita (403)", per quelle chiavi serve la loro approvazione.

### L'indirizzo per gli avvisi di eBay

`servizi/ebay-avvisi` è un servizio minuscolo da mettere su Vercel (piano gratuito), con due impostazioni:

- `EBAY_ENDPOINT` = l'indirizzo completo, per esempio `https://NOME.vercel.app/api/avvisi`, identico a quello scritto su eBay;
- `EBAY_VERIFICATION_TOKEN` = una parola inventata di 32-80 caratteri (lettere, numeri, `_` e `-`), la stessa scritta su eBay.

Il Cert ID è una password: non va mai scritto nel codice o mandato in chat, solo nei segreti di GitHub.
