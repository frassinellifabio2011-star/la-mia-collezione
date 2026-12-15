// Alla fine del giro della notte: scrive in dati/stato.json la data dei dati di ogni parte, letta dentro i file.
// L'app e scripts/guardia.mjs la usano per accorgersi se qualcosa si è fermato (vedi src/lib/statoCore.ts).
import { readFile, writeFile } from 'node:fs/promises'

const OUT = process.env.OUT ?? 'dati'
const PARTS = {
  cardmarket: ['cardmarket/sigillati.json', (j) => j.at],
  oracolo: ['oracolo/modello.json', (j) => j.updated],
  storico: ['storico/indice.json', (j) => j.weeks?.at(-1)],
  sigillati: ['sig-storico/oracolo.json', (j) => j.at],
  giapponesi: ['oriente/idx.json', (j) => j.at],
  hype: ['hype/oggi.json', (j) => j.at],
}
const stato = {}
for (const [id, [file, date]] of Object.entries(PARTS)) {
  try {
    const at = date(JSON.parse(await readFile(`${OUT}/${file}`, 'utf8')))
    if (at) stato[id] = at
  } catch (e) {
    console.log(`Stato: ${file} non leggibile (${e.message})`)
  }
}
await writeFile(`${OUT}/stato.json`, JSON.stringify(stato))
console.log('Stato dei dati:', stato)
