// Tests du moteur d'explications (sans LLM) via vite ssrLoadModule.
import { createServer } from 'vite'

const path = (p) => new URL(p, import.meta.url).pathname

const server = await createServer({
  configFile: false,
  root: path('../'),
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
})

const { explainMove } = await server.ssrLoadModule('/src/analysis/moveExplanations.ts')
const { winPercent } = await server.ssrLoadModule('/src/analysis/winPercent.ts')

const pct = (cp) => String(Math.round(winPercent(cp)))

let passed = 0
let failed = 0
const check = (label, actual, predicate) => {
  const ok = predicate(actual)
  if (ok) passed += 1
  else {
    failed += 1
    console.error(`FAIL: ${label}\n  → ${JSON.stringify(actual)}`)
  }
}

const white = (fen, san, bestSan, cpBefore, cpAfter) =>
  explainMove('fr', { fen, san, bestSan, bestUci: undefined, beforeCp: cpBefore, afterCp: cpAfter, color: 'white' })

// 1. Mat en un coup raté.
{
  const fen = '6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1'
  const out = white(fen, 'Re1', 'Rd8#', 600, 0)
  check('mat raté: mentionne Rd8#', out, (s) => s.includes('Rd8#') && s.includes('mat'))
  check('mat raté: quantifie la baisse', out, (s) => s.includes(pct(600)) && s.includes(pct(0)))
}

// 2. Prise gagnante ignorée (dame vs rien).
{
  const fen = 'k7/8/8/8/3qR3/8/8/K7 w - - 0 1'
  const out = white(fen, 'Re1', 'Rxd4', 600, -600)
  check('prise gagnante: mentionne Rxd4 et la dame', out, (s) => s.includes('Rxd4') && s.includes('dame'))
  check('prise gagnante: quantifie', out, (s) => s.includes(pct(600)) && s.includes(pct(-600)))
}

// 3. Mauvaise cible de prise (tour > pion).
{
  const fen = 'k7/8/8/8/1p2Rr2/8/8/K7 w - - 0 1'
  const out = white(fen, 'Rxb4', 'Rxf4', 500, 200)
  check('mauvaise cible: compare pion et tour', out, (s) => s.includes('pion') && s.includes('Rxf4'))
}

// 4. Pièce devenue sans défense (Cavalier c5 attaque Te4).
{
  const fen = 'k7/8/8/2n5/8/8/8/K3R3 w - - 0 1'
  const out = white(fen, 'Re4', 'Rd1', 500, 0)
  check('tour sans défense signalée', out, (s) => s.includes('tour en e4'))
}

// 5. Bon coup joué (exactement le meilleur).
{
  const fen = 'k7/1p6/8/8/8/8/8/KR6 w - - 0 1'
  const out = white(fen, 'Rxb7+', 'Rxb7+', 600, 650)
  check('bon coup: message positif', out, (s) => s.includes('Exactement le coup'))
}

// 6. Échec forcé disponible.
{
  const fen = 'k7/8/8/8/8/8/8/K5R1 w - - 0 1'
  const out = white(fen, 'Re1', 'Rg8+', 500, 100)
  check('échec forcé: mentionne Rg8+', out, (s) => s.includes('Rg8+') && s.includes('échec'))
}

// 7. Roque raté.
{
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 3'
  const out = white(fen, 'Bd3', 'O-O', 300, 50)
  check('roque raté: le roi à l’abri', out, (s) => s.includes('O-O') && s.includes('roi à l’abri'))
}

// 8. Fallback générique (aucune règle ne s’applique).
{
  const fen = 'k7/8/8/8/8/8/8/K7 w - - 0 1'
  const out = white(fen, 'Kb1', 'Ka2', 100, -100)
  check('fallback: mentionne le meilleur coup', out, (s) => s.includes('Ka2'))
  check('fallback: quantifie', out, (s) => s.includes('chances de gain') && s.includes(pct(100)) && s.includes(pct(-100)))
}

// 9. Point de vue des Noirs (cp POV blancs inversés).
{
  const fen = 'k7/8/8/3q4/4R3/8/8/K7 b - - 0 1'
  const out = explainMove('fr', {
    fen,
    san: 'Qd7',
    bestSan: 'Qxe4',
    bestUci: undefined,
    beforeCp: -200,
    afterCp: 200,
    color: 'black',
  })
  check('noirs: prise gagnante Qxe4', out, (s) => s.includes('Qxe4'))
  check('noirs: quantification POV noirs', out, (s) => s.includes(pct(200)) && s.includes(pct(-200)))
}

// 10. Langue anglaise.
{
  const fen = 'k7/8/8/2n5/8/8/8/K3R3 w - - 0 1'
  const out = explainMove('en', {
    fen,
    san: 'Re4',
    bestSan: 'Rd1',
    bestUci: undefined,
    beforeCp: 500,
    afterCp: 0,
    color: 'white',
  })
  check('en: rook on e4 signalé', out, (s) => s.includes('rook on e4'))
}

// 11. winPercent reste cohérent.
check('winPercent(0)=50', winPercent(0), (v) => v === 50)
check('winPercent(300)∈[70,80]', winPercent(300), (v) => v > 70 && v < 80)

await server.close()
console.log(`${passed} assertions passed, ${failed} failed`)
if (failed > 0) process.exit(1)
