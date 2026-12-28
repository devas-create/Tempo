/**
 * Les constats affichés sur un lot de parties se retrouvent-ils sur le lot suivant ?
 * Usage : node scripts/measure-stability.mjs <analyses.json>
 * Le fichier contient un tableau de parties analysées (celles de la sauvegarde Tempo).
 * Un constat fiable va presque toujours dans le même sens ensuite ; 50 %, c'est le hasard.
 */
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const file = process.argv[2]
if (!file) {
  console.error('Usage : node scripts/measure-stability.mjs <analyses.json>')
  process.exit(1)
}
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true } })

try {
  const { buildThemeBoard } = await server.ssrLoadModule('/src/analysis/themeBoard.ts')
  const data = JSON.parse(readFileSync(file, 'utf8'))
  const games = (Array.isArray(data) ? data : data.games).slice().sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  for (const size of [30, 50, 100, 150]) {
    let shown = 0
    let same = 0
    for (let start = 0; start + 2 * size <= games.length; start += size) {
      const next = buildThemeBoard(games.slice(start + size, start + 2 * size))
      for (const row of buildThemeBoard(games.slice(start, start + size)).situations) {
        const later = next.situations.find((item) => item.key === row.key)
        if (!later || (row.verdict !== 'weak' && row.verdict !== 'strong')) continue
        shown += 1
        if (Math.sign(later.rate - later.reference) === Math.sign(row.rate - row.reference)) same += 1
      }
    }
    console.log(`Lots de ${size} parties : ${shown} constats, ${same} dans le même sens au lot suivant`)
  }
} finally {
  await server.close()
}
