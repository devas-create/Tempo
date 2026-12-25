// Mesure les détecteurs de motifs sur des puzzles Lichess étiquetés (CSV au format database.lichess.org).
// Usage : node scripts/eval-detectors.mjs puzzles.csv [nombre maximal]
import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { createServer } from 'vite'

// Thème Lichess -> motif Tempo. Mats et sacrifices dépendent des données Stockfish : non mesurés ici.
const THEMES = { fork: 'fork', pin: 'pin', skewer: 'skewer', discoveredAttack: 'discovered-attack', doubleCheck: 'double-check', promotion: 'promotion' }

const [file, max = '5000'] = process.argv.slice(2)
if (!file) {
  console.error('Usage : node scripts/eval-detectors.mjs puzzles.csv [nombre maximal]')
  process.exit(1)
}

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
try {
  const { detectSkillDiagnostics } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')
  const stats = Object.fromEntries(Object.values(THEMES).map((id) => [id, { labelled: 0, seen: 0, detected: 0, confirmed: 0 }]))
  let read = 0
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (read >= Number(max)) break
    // PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,...
    const columns = line.trim().split(',')
    const moves = columns[2]?.split(' ')
    if (!moves || moves.length < 2 || columns[0] === 'PuzzleId') continue
    let position, other
    const solution = moves.slice(1)
    try {
      // Le premier coup est celui de l'adversaire : la solution commence juste après.
      position = new Chess(columns[1])
      position.move({ from: moves[0].slice(0, 2), to: moves[0].slice(2, 4), promotion: moves[0][4] })
      other = position.moves({ verbose: true }).find((m) => m.from + m.to + (m.promotion ?? '') !== solution[0])
    } catch {
      continue
    }
    if (!other) continue
    read += 1
    const color = position.turn() === 'w' ? 'white' : 'black'
    const sign = color === 'white' ? 1 : -1
    // On simule une occasion manquée : un autre coup est joué et l'avantage disparaît.
    const result = detectSkillDiagnostics([{
      id: columns[0], color, date: '2026-01-01', errors: [],
      moves: [{ ply: 0, san: other.san, fen: position.fen(), playedUci: other.from + other.to + (other.promotion ?? ''),
        bestUci: solution[0], bestPv: solution, beforeCp: 500 * sign, afterCp: -500 * sign }],
    }])
    const labels = new Set((columns[7] ?? '').split(' ').map((theme) => THEMES[theme]))
    for (const [id, item] of Object.entries(stats)) {
      const detected = result.find((d) => d.themeId === id).missed > 0
      if (labels.has(id)) item.labelled += 1
      if (detected) item.detected += 1
      if (labels.has(id) && detected) item.confirmed += 1
    }
  }

  const pct = (part, total) => (total ? `${Math.round((part / total) * 100)} %` : '—')
  console.log(`${read} puzzles lus`)
  console.table(Object.fromEntries(Object.entries(stats).map(([id, s]) => [id, {
    'puzzles étiquetés': s.labelled,
    'repérés par Tempo': pct(s.confirmed, s.labelled),
    'détections sans étiquette': pct(s.detected - s.confirmed, s.detected),
  }])))
} finally {
  await server.close()
}
