# La Mia Collezione

App personale per gestire la collezione di carte (Pokémon, Magic, Tomodachi Press e altri set personalizzati).
È una PWA: si installa su telefono Android e PC Windows e funziona anche offline.

## Comandi

```bash
npm install            # installa le dipendenze (solo la prima volta)
npm run dev            # versione di sviluppo: http://localhost:5173
npm run build          # crea la versione finale nella cartella dist/
npm run preview        # prova la versione finale: http://localhost:4173
node scripts/make-icons.mjs   # rigenera le icone da public/icon.svg
```

## Come è fatta

- `src/db.ts`: database locale (IndexedDB tramite Dexie): set, carte, collezione, foto
- `src/sources/`: da dove arrivano i dati
  - `pokemon.ts`: TCGdex, carte in italiano e prezzi Cardmarket
  - `magic.ts`: Scryfall, carte e prezzi Cardmarket in €
- `src/lib/catalog.ts`: aggiunta/rimozione copie, aggiornamento prezzi, set personalizzati
- `src/components/Album.tsx`: vista raccoglitore a 9 tasche
- `src/pages/`: le schermate dell'app

I dati restano solo sul dispositivo: usa **Altro → Crea backup** per salvarli o spostarli su un altro dispositivo.
