// Icone delle scorciatoie (tieni premuta l'icona dell'app): disegno a linea su cerchio scuro
// Uso: node scripts/make-shortcut-icons.mjs
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

const ICONS = {
  rapido: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  fiera: '<path d="M3 9l1.5-5h15L21 9M3 9h18M4 9v11h16V9M9 20v-6h6v6"/>',
  riconosci: '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3"/><circle cx="12" cy="12" r="3"/>',
  bluray: '<path d="M3 5v14M7 5v14M11 5v14M15 5v14M19 5v14" stroke-width="1.4"/>',
  cerca: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
}
for (const [name, path] of Object.entries(ICONS)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
  <circle cx="48" cy="48" r="48" fill="#16181b"/>
  <g transform="translate(24 24) scale(2)" fill="none" stroke="#f2f2f0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${path}</g>
</svg>`
  await sharp(Buffer.from(svg)).resize(96, 96).png().toFile(fileURLToPath(new URL(`../public/shortcuts/${name}.png`, import.meta.url)))
}
console.log('Icone delle scorciatoie generate in public/shortcuts/')
