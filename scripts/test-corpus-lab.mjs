import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

// Fourchette silencieuse : Qd5 attaque le cavalier d7 et la tour a8 sans prise ni échec,
// la variante moteur prend la tour : motif prouvé, et étiquette moteur « coup silencieux gagnant ».
const QUIET_FORK_FEN = 'r6k/3n4/8/8/8/8/8/3Q2K1 w - - 19 20'
const QUIET_FORK_PV = ['d1d5', 'd7f8', 'd5a8']
// Promotion préparée : b6-b7 (ni prise ni échec) rend la promotion b8=Q nouvellement possible.
const QUIET_MATE_FEN = '7k/7p/1P6/8/8/8/8/6K1 w - - 25 40'
const QUIET_MATE_PV = ['b6b7', 'h8g8', 'b7b8q']
// Clouage absolu réel (Cav d7 cloué par Bb5 devant le roi e8) mais variante sans gain : rien de pris, motif non prouvé.
const NOISY_PIN_FEN = '4k3/3n4/8/8/B7/8/8/4K3 w - - 10 20'
const NOISY_PIN_PV = ['a4b5', 'e8d8']

try {
  const {
    buildEngineCorpus,
    buildEngineCorpusSample,
    summarizeEngineCorpus,
    replayEngineCorpus,
  } = await server.ssrLoadModule('/src/analysis/corpusLab.ts')

  // Un échantillon : fourchette prouvée + étiquette moteur coup silencieux.
  const fork = buildEngineCorpusSample(0, 12, QUIET_FORK_FEN, 'd1d5', QUIET_FORK_PV, 'd1d5')
  assert.ok(fork, 'la fourchette silencieuse doit produire un échantillon')
  assert.ok(fork.flagged.includes('fork'), 'le détecteur doit allumer fourchette sur Qd5')
  assert.ok(fork.proved.includes('fork'), 'la variante moteur prouve la fourchette (tour prise)')
  assert.equal(fork.engineQuiet, true, 'Qd5 est un coup silencieux gagnant selon l’étiquette moteur')
  assert.ok(!('url' in fork) && !('opponent' in fork), 'aucun champ identifiant la partie dans l’échantillon')
  assert.equal(fork.sampleId, '0-12')

  // Menace de mat silencieuse : détectée comme coup calme, et étiquette moteur coup silencieux (mat au bout de la ligne).
  const mate = buildEngineCorpusSample(2, 20, QUIET_MATE_FEN, 'b6b7', QUIET_MATE_PV)
  assert.ok(mate, 'la menace de mat silencieuse doit produire un échantillon')
  assert.ok(mate.flagged.includes('quiet-move'), 'Qd5 avec menace de mat est un coup silencieux détecté')
  assert.equal(mate.engineQuiet, true, 'la variante finit par b8=Q : coup silencieux gagnant')

  // Un échantillon bruité : clouage allumé, variante sans gain, rien de prouvé pour le clouage.
  const noisy = buildEngineCorpusSample(1, 6, NOISY_PIN_FEN, 'a4b5', NOISY_PIN_PV)
  assert.ok(noisy, 'le clouage géométrique doit produire un échantillon')
  assert.ok(noisy.flagged.includes('pin'), 'Bb5 allume le clouage')
  assert.ok(!noisy.proved.includes('pin'), 'la variante sans prise ne prouve pas le clouage')
  assert.equal(noisy.engineQuiet, false, 'une variante qui ne gagne rien n’est pas un coup silencieux gagnant')

  // Échantillons invalides : pas de variante, variante incohérente, UCI mal formé.
  assert.equal(buildEngineCorpusSample(0, 0, QUIET_FORK_FEN, 'd1d5', []), null, 'pas de variante, pas d’échantillon')
  assert.equal(buildEngineCorpusSample(0, 0, QUIET_FORK_FEN, 'd1d5', ['a1a2']), null, 'la variante doit commencer par le meilleur coup')
  assert.equal(buildEngineCorpusSample(0, 0, QUIET_FORK_FEN, 'd1d5x', QUIET_FORK_PV), null, 'UCI mal formé refusé')

  // Corpus complet : dédoublonnage par position + coup, résumé et bruit.
  const games = [
    { moves: [{ ply: 12, fen: QUIET_FORK_FEN, bestUci: 'd1d5', bestPv: QUIET_FORK_PV, playedUci: 'd1d5' }] },
    { moves: [{ ply: 6, fen: NOISY_PIN_FEN, bestUci: 'a4b5', bestPv: NOISY_PIN_PV }] },
    // Position identique à la première : ne compte qu'une fois.
    { moves: [{ ply: 3, fen: QUIET_FORK_FEN, bestUci: 'd1d5', bestPv: QUIET_FORK_PV }] },
    // Analyse ancienne sans variante : exclue.
    { moves: [{ ply: 4, fen: NOISY_PIN_FEN, bestUci: 'a4b5' }] },
    // Menace de mat silencieuse.
    { moves: [{ ply: 20, fen: QUIET_MATE_FEN, bestUci: 'b6b7', bestPv: QUIET_MATE_PV }] },
  ]
  const built = await buildEngineCorpus(games)
  assert.equal(built.schemaVersion, 1)
  assert.equal(built.source, 'analyzed-games-engine-pv')
  assert.equal(built.samples.length, 3, 'positions identiques dédoublonnées, analyses sans variante exclues')

  const summary = summarizeEngineCorpus(built.samples)
  assert.equal(summary.fork.flagged, 1)
  assert.equal(summary.fork.proved, 1)
  assert.equal(summary.fork.noise, 0, 'une fourchette prouvée n’est pas du bruit')
  assert.equal(summary.pin.flagged, 1)
  assert.equal(summary.pin.proved, 0)
  assert.equal(summary.pin.noise, 1, 'le clouage sans preuve compte comme bruit')
  assert.equal(summary.engineQuietTotal, 2, 'fourchette gagnante + promotion préparée : deux coups silencieux gagnants')
  assert.equal(summary.engineQuietDetected, 1, 'seule la promotion préparée est vue comme coup calme par le détecteur')

  // Rejouer un export : forme valide acceptée, forme invalide refusée.
  const replayed = replayEngineCorpus(JSON.parse(JSON.stringify(built)))
  assert.equal(replayed.samples.length, 3)
  assert.throws(() => replayEngineCorpus({ schemaVersion: 2, source: 'analyzed-games-engine-pv', samples: [] }), 'mauvaise version refusée')
  assert.throws(() => replayEngineCorpus({ schemaVersion: 1, source: 'lichess-api-puzzle-next', samples: [] }), 'mauvaise source refusée')

  console.log('corpus lab: all assertions passed')
} finally {
  await server.close()
}
