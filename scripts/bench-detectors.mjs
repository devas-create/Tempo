// Mesure les détecteurs sur de vrais puzzles Lichess, sans rien tester à la main : npm run bench
// Puzzles : base Lichess (CC0) triée par thème, lue dans le dépôt github.com/pwenker/chessli2,
// cloné au premier lancement (ou dossier passé en argument). N=1000 par thème par défaut.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import { Chess } from 'chess.js'

const N = Number(process.env.N ?? 1000)
const cache = 'node_modules/.cache/tempo-bench'
const dir = resolve(process.argv[2] ?? join(cache, 'puzzles'))
if (!existsSync(dir)) {
  execFileSync('git', ['clone', '--depth', '1', '-q', 'https://github.com/pwenker/chessli2', cache], { stdio: 'inherit' })
}

/** Le premier coup du PGN est celui de l'adversaire : la solution commence au suivant. */
function toPuzzle(fen, moves) {
  const chess = new Chess(fen)
  const sans = moves.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/)
  chess.move(sans[0])
  const start = chess.fen()
  const solution = sans.slice(1).map((san) => {
    const move = chess.move(san)
    return move.from + move.to + (move.promotion ?? '')
  })
  return { fen: start, solution }
}

function load(angle) {
  const text = readFileSync(join(dir, `${angle}.csv`), 'utf8')
  const all = [...text.matchAll(/\[FEN ""([^"]+)""\]\n\[SetUp ""1""\]\n\n([^*]+)\*/g)]
  const step = Math.floor(all.length / N) || 1
  return all.filter((_, i) => i % step === 0).slice(0, N).flatMap((m) => {
    try { return [toPuzzle(m[1], m[2])] } catch { return [] }
  })
}

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true } })
const { EVAL_THEMES, detectedInPuzzle } = await server.ssrLoadModule('/src/analysis/detectorEval.ts')
const { detectSkillDiagnostics } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')

/** Ce que les stats du Bilan compteraient « manqué » si le joueur ratait la solution. */
function countedAsMissed({ fen, solution }) {
  const position = new Chess(fen)
  const other = position.moves({ verbose: true }).find((m) => m.from + m.to + (m.promotion ?? '') !== solution[0])
  if (!other) return new Set()
  const color = position.turn() === 'w' ? 'white' : 'black'
  const sign = color === 'white' ? 1 : -1
  const result = detectSkillDiagnostics([{
    id: 'bench', opponent: '', color, result: 'loss', date: '2026-01-01', url: '', timeClass: 'rapid', errors: [],
    moves: [{
      ply: 0, san: other.san, fen, playedUci: other.from + other.to + (other.promotion ?? ''),
      bestUci: solution[0], bestPv: solution, beforeCp: 500 * sign, afterCp: -500 * sign,
    }],
  }])
  return new Set(result.filter((item) => item.missed > 0).map((item) => item.themeId))
}

const results = EVAL_THEMES.flatMap(({ angle, id }) => load(angle).map((puzzle) => ({
  id, shape: detectedInPuzzle(puzzle.fen, puzzle.solution), stats: countedAsMissed(puzzle),
})))
const share = (list, test) => `${Math.round((100 * list.filter(test).length) / (list.length || 1))} %`
console.log('thème               forme  stats  | autres puzzles : forme  stats')
for (const { id } of EVAL_THEMES) {
  const own = results.filter((r) => r.id === id)
  const others = results.filter((r) => r.id !== id)
  console.log(id.padEnd(18), share(own, (r) => r.shape.has(id)).padStart(6), share(own, (r) => r.stats.has(id)).padStart(6),
    '|'.padStart(2), share(others, (r) => r.shape.has(id)).padStart(21), share(others, (r) => r.stats.has(id)).padStart(6))
}
await server.close()
