// Tests du moteur d'explications (sans LLM) via vite ssrLoadModule.
import { createServer } from 'vite'

const path = (p) => new URL(p, import.meta.url).pathname

const server = await createServer({
  configFile: false,
  root: path('../'),
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const { explainMove, explainMoveDetailed } = await server.ssrLoadModule('/src/analysis/moveExplanations.ts')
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
  check('mat raté: mentionne Td8#', out, (s) => s.includes('Td8#') && s.includes('mat'))
  check('mat raté: quantifie la baisse', out, (s) => s.includes(pct(600)) && s.includes(pct(0)))
}

// 2. Prise gagnante ignorée (dame vs rien).
{
  const fen = 'k7/8/8/8/3qR3/8/8/K7 w - - 0 1'
  const out = white(fen, 'Re1', 'Rxd4', 600, -600)
  check('prise gagnante: mentionne Rxd4 et la dame', out, (s) => s.includes('Txd4') && s.includes('dame'))
  check('prise gagnante: quantifie', out, (s) => s.includes(pct(600)) && s.includes(pct(-600)))
}

// 3. Mauvaise cible de prise (tour > pion).
{
  const fen = 'k7/8/8/8/1p2Rr2/8/8/K7 w - - 0 1'
  const out = white(fen, 'Rxb4', 'Rxf4', 500, 200)
  check('mauvaise cible: compare pion et tour', out, (s) => s.includes('pion') && s.includes('Txf4'))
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
  check('échec forcé: mentionne Rg8+', out, (s) => s.includes('Tg8+') && s.includes('échec'))
}

// 7. Fourchette ratée (cavalier attaque roi et tour).
{
  const fen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1'
  const out = white(fen, 'Ne3', 'Nc7+', 500, 100)
  check('fourchette: mentionne Nc7+ et les cibles', out, (s) => s.includes('Cc7+') && s.includes('fourchette') && s.includes('roi') && s.includes('tour'))
}

// 8. Mat adverse laissé passer (back rank).
{
  const fen = '4r1k1/5ppp/8/8/8/8/PPPP1PPP/6K1 w - - 0 1'
  const out = white(fen, 'a4', 'h3', 100, -800)
  check('mat adverse: mentionne Re1#', out, (s) => s.includes('Te1#') && s.includes('mat'))
}

// 9. Mat forcé en plusieurs coups raté.
{
  const fen = 'k7/8/8/8/8/8/8/K6Q w - - 0 1'
  const out = explainMove('fr', {
    fen,
    san: 'Qh6',
    bestSan: 'Qh5',
    bestUci: undefined,
    bestMate: 3,
    beforeCp: 900,
    afterCp: 200,
    color: 'white',
  })
  check('mat forcé: mentionne 3 coups', out, (s) => s.includes('mat forcé en 3') && s.includes('Dh5'))
}

// 10. Promotion ratée.
{
  const fen = 'k7/4P3/8/8/8/8/8/K7 w - - 0 1'
  const out = white(fen, 'Kb2', 'e8=Q', 900, 400)
  check('promotion: mentionne e8=Q', out, (s) => s.includes('e8=D') && s.includes('promouvoir' ) || s.includes('promouvait'))
}

// 11. La dame tombe (attaquée par moins cher, sans défense).
{
  const fen = 'k7/8/8/8/8/2n5/8/K2Q4 w - - 0 1'
  const out = white(fen, 'Qd5', 'Qe2', 900, -400)
  check('dame tombée: message dédié + attaquant nommé', out, (s) => s.includes('Ta dame est tombée') && s.includes('cavalier en c3'))
}

// 12. Bon coup : pièce attaquée mise en sécurité.
{
  const fen = 'k7/8/8/8/8/3n4/8/K1R5 w - - 0 1'
  const out = explainMove('fr', { fen, san: 'Rc2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white' })
  check('pièce sauvée: message dédié', out, (s) => s.includes('mise en sécurité') && s.includes('tour'))
}

// 13. Roque raté.
{
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 3'
  const out = white(fen, 'Bd3', 'O-O', 300, 50)
  check('roque raté: le roi à l’abri', out, (s) => s.includes('O-O') && s.includes('roi à l’abri'))
}

// 8. Fallback générique (aucune règle ne s’applique).
{
  const fen = 'k7/8/8/8/8/8/8/K7 w - - 0 1'
  const out = white(fen, 'Kb1', 'Ka2', 100, -100)
  check('fallback: mentionne le meilleur coup', out, (s) => s.includes('Ra2'))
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
  check('noirs: prise gagnante Qxe4', out, (s) => s.includes('Dxe4'))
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

// 14. Bon coup : clouage créé (Dame e2 cloue le cavalier e5 au roi e8).
{
  const fen = '4k3/8/8/4n3/8/8/8/3QK3 w - - 0 1'
  const out = explainMove('fr', { fen, san: 'Qe2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white' })
  check('clouage créé: message dédié', out, (s) => s.includes('cloue') && s.includes('cavalier en e5'))
}

// 15. Erreur : le coup bloque un échec mais se fait clouer.
{
  const fen = '4r1k1/8/8/8/6N1/2B5/6PP/4K3 w - - 0 1'
  const out = white(fen, 'Ne5', 'Ne3', 0, -200)
  check('pièce clouée: message dédié', out, (s) => s.includes('cloué par') && s.includes('tour en e8'))
}

// 16. Bon coup : pion passé poussé.
{
  const fen = '7k/8/8/4P3/8/8/8/K7 w - - 0 1'
  const out = explainMove('fr', { fen, san: 'e6', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white' })
  check('pion passé: message dédié', out, (s) => s.includes('pion passé'))
}

// 17. Erreur : roi bloqué sur sa dernière rangée.
{
  const fen = 'r6k/8/8/8/1Q6/8/3PPP2/3RKB2 w - - 0 1'
  const out = white(fen, 'Qb7', undefined, 0, -200)
  check('dernière rangée: avertissement', out, (s) => s.includes('manque d’air') && s.includes('dernière rangée'))
}

// 18. Bon coup : développement à l'ouverture.
{
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 0 3'
  const out = explainMove('fr', { fen, san: 'Nf3', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 4 })
  check('développement: message dédié', out, (s) => s.includes('développes ton cavalier'))
}

// 19. Bon coup : fourchette jouée.
{
  const fen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1'
  const out = white(fen, 'Nc7+', undefined, 0, 0)
  check('fourchette jouée: message dédié', out, (s) => s.includes('Fourchette !') && s.includes('roi (e8)') && s.includes('tour (a8)'))
}

// 20. Structure : motif + plusieurs phrases + quantification.
{
  const fen = '6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Re1', bestSan: 'Rd8#', bestUci: undefined, beforeCp: 600, afterCp: 0, color: 'white' })
  check('structure: motif mate', out.motif, (m) => m === 'mate')
  check('structure: label Mat', out.motifLabel, (l) => l === 'Mat')
  check('structure: 3 phrases (fait + conseil + quantification)', out.text, (t) => t.includes('mat en un coup') && t.includes('coups forcés') && t.includes('chances de gain'))
  check('structure: quantification présente', out.text, (s) => s.includes('chances de gain'))
}

// 22. Multi-messages : une erreur renvoie plusieurs messages (faits + contexte + mesure).
{
  const fen = '4r1k1/8/8/8/6N1/2B5/6PP/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Ne5', bestSan: 'Ne3', bestUci: undefined, beforeCp: 0, afterCp: -200, color: 'white' })
  check('multi: au moins 3 messages', out.facts.length, (n) => n >= 3)
  check('multi: contient le clouage', out.text, (s) => s.includes('cloué par'))
  check('multi: contexte matériel présent', out.text, (s) => s.includes('échange') || s.includes('matériel'))
}

// 23. Multi-messages : un bon coup a aussi plusieurs messages.
{
  const fen = '4k3/8/8/4n3/8/8/8/3QK3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Qe2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white' })
  check('multi bon coup: au moins 2 messages', out.facts.length, (n) => n >= 2)
  check('multi bon coup: clouage + contexte', out.text, (s) => s.includes('cloue') && s.includes('matériel'))
}

// 24. Contexte ouverture : roi au centre signalé.
{
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 0 3'
  const out = explainMoveDetailed('fr', { fen, san: 'Nf3', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 4 })
  check('ouverture: roi au centre + développement', out.text, (s) => s.includes('roi est encore au centre') && s.includes('développes ton cavalier'))
}

// 25. Contexte finale : dames hors plateau.
{
  const fen = 'k7/8/8/8/8/8/8/K6R w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kb2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white' })
  check('finale: message dédié', out.text, (s) => s.includes('La finale approche'))
}

// 26. Contexte : pion adverse à un pas de la dame.
{
  const fen = 'k7/8/8/8/8/8/1p6/1K6 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Ka2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('pion adverse: urgence signalée', out.text, (s) => s.includes('pion adverse en b2') && s.includes('un pas de la dame'))
}

// 27. Contexte : ton pion passé.
{
  const fen = 'k7/8/8/8/8/8/P7/1K6 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kc2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('pion passé: atout signalé', out.text, (s) => s.includes('pion passé (a2)'))
}

// 28. Contexte : paire de fous + matériel.
{
  const fen = 'k7/8/8/8/8/8/8/2B2B1K w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kg1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('paire de fous + matériel', out.text, (s) => s.includes('paire de fous') && s.includes('matériel'))
}

// 29. Option withMeasure: false → pas de phrase « chances de gain ».
{
  const fen = '6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Re1', bestSan: 'Rd8#', bestUci: undefined, beforeCp: 600, afterCp: 0, color: 'white', withMeasure: false })
  check('withMeasure: sans quantification', out.text, (s) => !s.includes('chances de gain') && s.includes('mat en un coup'))
}

// 30. winPercent reste cohérent.
check('winPercent(0)=50', winPercent(0), (v) => v === 50)
check('winPercent(300)∈[70,80]', winPercent(300), (v) => v > 70 && v < 80)

// 31. Bon coup : enfilade jouée.
{
  const fen = '1r4k1/8/8/1q6/8/8/2K5/R7 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Rb1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('enfilade jouée: message dédié', out.text, (s) => s.includes('enfilade') && s.includes('b5') && s.includes('b8'))
}

// 32. Erreur : enfilade ratée.
{
  const fen = '1r4k1/8/8/1q6/8/8/2K5/R7 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Rc1', bestSan: 'Rb1', bestUci: 'a1b1', beforeCp: 0, afterCp: -200, color: 'white' })
  check('enfilade ratée: message dédié', out.text, (s) => s.includes('était une enfilade') && s.includes('b5'))
}

// 33. Erreur : pièce surchargée après le coup.
{
  const fen = '3rr1k1/8/8/8/4N3/8/3RQ3/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kf1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: -200, color: 'white' })
  check('surchargée: message dédié', out.text, (s) => s.includes('surchargée') && s.includes('dame'))
}

// 34. Contexte : trouée (niveau intermédiaire).
{
  const fen = 'k7/8/8/4p3/8/8/7P/6K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kf1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1000 })
  check('trouée: message dédié', out.text, (s) => s.includes('trouée') && /case [a-h][1-8]/.test(s))
}

// 35. Erreur : abri du roi fissuré par un coup de pion.
{
  const fen = 'r4rk1/pp3ppp/8/8/8/8/PP3PPP/R4RK1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'g4', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: -200, color: 'white' })
  check('abri fissuré: message dédié', out.text, (s) => s.includes('abri'))
}

// 36. Filtrage par niveau : Elo élevé → plus de message « matériel » évident.
{
  const fen = 'k7/8/8/8/8/8/8/KQ6 w - - 0 1'
  const high = explainMoveDetailed('fr', { fen, san: 'Kb2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1500 })
  const low = explainMoveDetailed('fr', { fen, san: 'Kb2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('niveau 1500: pas de message matériel', high.text, (s) => !s.includes('matériel'))
  check('niveau non défini: message matériel présent', low.text, (s) => s.includes('matériel'))
}

// 37. Bon coup : tour en 7e rangée.
{
  const fen = '6k1/r4ppp/8/8/8/8/8/1R5K w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Rb7', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('7e rangée: message dédié', out.text, (s) => s.includes('7e rangée'))
}

// 38. Bon coup : cavalier en avant-poste.
{
  const fen = '6k1/8/8/8/2NP4/8/8/K7 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Ne5', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('avant-poste: message dédié', out.text, (s) => s.includes('avant-poste') && s.includes('e5'))
}

// 39. Bon coup : gain d'échange.
{
  const fen = '4k3/8/8/3r4/8/2N5/8/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Nxd5', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('échange gagné: message dédié', out.text, (s) => s.includes('échange'))
}

// 40. Bon coup : dame adverse capturée.
{
  const fen = '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Rxd5', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('dame capturée: message dédié', out.text, (s) => s.includes('dame adverse'))
  check('prise: ne prétend pas qu’elle est gratuite', out.text, (s) => s.includes('Vérifie tout de même les possibilités de reprise') && !s.includes('sans contrepartie'))
}

// 41. Contexte : roi encore au centre en plein milieu de jeu.
{
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w - - 4 8'
  const out = explainMoveDetailed('fr', { fen, san: 'Nd5', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 15 })
  check('roi au centre: message dédié', out.text, (s) => s.includes('roque'))
}

// 42. Contexte : tour inactive sur sa case de départ (niveau avancé).
{
  const fen = '4k3/8/8/8/8/8/P7/R3K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kd2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1300 })
  check('tour inactive: message dédié', out.text, (s) => s.includes('tour en a1'))
}

// 43. Contexte : fou enfermé derrière ses pions (niveau avancé).
{
  const fen = '4k3/8/8/8/8/8/1PPP4/2B1K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kf1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1200 })
  check('fou enfermé: message dédié', out.text, (s) => s.includes('fou en c1'))
}

// 44. Bon coup : batterie de tours doublées.
{
  const fen = '4k3/8/8/R7/8/8/8/3RK3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Rad5', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('batterie de tours: message dédié', out.text, (s) => s.includes('Batterie de tours') && s.includes('colonne d'))
}

// 45. Bon coup : tour derrière pion passé (Tarrasch).
{
  const fen = '4k3/8/8/4P3/R7/8/8/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Re4', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('tour derrière pion passé: message dédié', out.text, (s) => s.includes('derrière ton pion passé'))
}

// 46. Bon coup : échange favorable alors qu'on mène.
{
  const fen = '4k3/8/8/3n4/4B3/8/8/4K2R w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Bxd5', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('échange favorable: message dédié', out.text, (s) => s.includes('chaque échange'))
}

// 47. Erreur : pièce prisonnière sans fuite.
{
  const fen = '4k2n/8/4B1P1/7P/8/8/8/6K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'g7', bestUci: undefined, bestSan: undefined, beforeCp: 600, afterCp: 200, color: 'white' })
  check('pièce adverse prisonnière: message dédié', out.text, (s) => s.includes('prisonnier') && s.includes('h8'))
}

// 48. Erreur : plusieurs pièces adverses visent le roi.
{
  const fen = '6k1/8/8/8/2b1qn2/8/1P6/6K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'b3', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: -200, color: 'white' })
  check('attaque sur le roi: message dédié', out.text, (s) => s.includes('3 pièces adverses') && s.includes('ton roi'))
}

// 49. Contexte : tour adverse sur la 2e rangée.
{
  const fen = '6k1/8/8/8/8/8/3r1P1P/6K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'g3', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('tour sur 2e rangée: message dédié', out.text, (s) => s.includes('2e rangée') && s.includes('d2'))
}

// 50. Erreur : pièce mineure adverse installée dans notre camp.
{
  const fen = '6k1/8/8/3n4/8/8/5P1P/6K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kf1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: -200, color: 'white' })
  check('pièce adverse installée: message dédié', out.text, (s) => s.includes('installé en d5') && s.includes('chasser'))
}

// 51. Contexte : danger de pat en gagnant largement.
{
  const fen = '7k/p5p1/6K1/8/8/8/8/Q7 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Qa2', bestUci: undefined, bestSan: undefined, beforeCp: 900, afterCp: 500, color: 'white', ply: 30 })
  check('danger de pat: message dédié', out.text, (s) => s.includes('pat'))
}

// 52. Contexte : majorité de pions (niveau avancé).
{
  const fen = '4k3/8/8/8/8/8/PPP2P1P/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kd2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1300 })
  check('majorité de pions: message dédié', out.text, (s) => s.includes('majorité de pions') && s.includes('aile dame'))
}

// 53. Contexte : îlots de pions (niveau débutant).
{
  const fen = '4k3/8/8/8/8/8/P1P1P3/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kd2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1100 })
  check('îlots de pions: message dédié', out.text, (s) => s.includes('îlots'))
}

// 54. Contexte : roi passif loin du centre en finale.
{
  const fen = '4k3/8/8/8/8/8/6P1/6K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kh1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1200 })
  check('roi passif en finale: message dédié', out.text, (s) => s.includes('loin du combat'))
}

// 55. Bon coup : tour sur colonne ouverte.
{
  const fen = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Rd1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('colonne ouverte: message dédié', out.text, (s) => s.includes('colonne d') && s.includes('territoire des tours'))
}

// 56. Bon coup : pièce sur case forte.
{
  const fen = '4k3/8/8/8/4B3/8/8/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Bd5', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('case forte: message dédié', out.text, (s) => s.includes('d5') && s.includes('chasser'))
}

// 57. Bon coup : tours connectées (développement terminé).
{
  const fen = '4k3/8/8/8/8/8/8/R2R2K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Rf1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 15 })
  check('tours connectées: message dédié', out.text, (s) => s.includes('tours sont connectées'))
}

// 58. Bon coup : second fou adverse capturé, paire obtenue.
{
  const fen = '4k1b1/8/8/3b4/8/5B2/8/2B3K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Bxd5', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('paire de fous gagnée: message dédié', out.text, (s) => s.includes('second fou'))
}

// 60. Contexte : pion passé bloqué par une pièce adverse.
{
  const fen = '4k3/8/4n3/4P3/8/8/8/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kd2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('pion passé bloqué: message dédié', out.text, (s) => s.includes('bloqué') && s.includes('e6'))
}

// 61. Contexte : l'adversaire a la paire de fous (niveau avancé).
{
  const fen = '4k1b1/8/8/8/8/8/1b6/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kd2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1300 })
  check('paire de fous adverse: message dédié', out.text, (s) => s.includes('paire de fous') && s.includes('adversaire'))
}

// 62. Contexte : échange cédé (niveau avancé).
{
  const fen = '4k3/8/8/3r4/8/8/4N3/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Nc3', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1300 })
  check('échange cédé: message dédié', out.text, (s) => s.includes('cédé l\'échange'))
}

// 63. Contexte : simplification en finale gagnante (niveau 1500).
{
  const fen = '4k3/8/8/8/8/8/PPP5/2R1K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kd2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1500 })
  check('simplification en finale: message dédié', out.text, (s) => s.includes('échange les pièces') && s.includes('pion passé'))
}

// 64. Contexte : îlots de pions adverses (niveau avancé).
{
  const fen = '4k3/p1p1p3/8/8/8/8/8/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kd2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1300 })
  check('îlots adverses: message dédié', out.text, (s) => s.includes('îlots de pions') && s.includes('adversaire'))
}

// 65. Contexte : fou mauvais gêné par ses pions (niveau avancé).
{
  const fen = '4k3/8/8/8/8/8/1P1P1P1P/2B1K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kf1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1300 })
  check('fou mauvais: message dédié', out.text, (s) => s.includes('mauvais') && s.includes('c1'))
}

// 66. Erreur : mon roi n'a plus aucune case de fuite.
{
  const fen = '7k/8/8/1b6/4q3/8/5P1P/R5K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Ra2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: -200, color: 'white', ply: 30 })
  check('roi sans air: message dédié', out.text, (s) => s.includes('aucune case de fuite'))
}

// 67. Bon coup : le roi adverse est étouffé.
{
  const fen = '3r2kr/5ppp/4N3/8/8/8/P7/6K1 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'a3', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('roi adverse sans cases de fuite: formulation prudente', out.text, (s) => s.includes('manque de cases de fuite') && !s.includes('étouffé'))
}

// 68. Contexte : course de pions (niveau libre).
{
  const fen = '6k1/8/8/p3P3/8/8/8/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kd2', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('course de pions: message dédié', out.text, (s) => s.includes('Course de pions') && s.includes('e5') && s.includes('a5'))
}

// 69. Bon coup : ma pièce attaque une pièce précieuse sans défense.
{
  const fen = '4k3/8/8/3r4/8/8/8/1N2K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Nc3', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30 })
  check('attaque pièce sans défense: message dédié', out.text, (s) => s.includes('sans défense') && s.includes('d5'))
}

// 70. Erreur : échange égal en retard matériel.
{
  const fen = '3r3k/8/2n5/8/3N4/8/8/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Nxc6', bestUci: undefined, bestSan: undefined, beforeCp: -300, afterCp: -500, color: 'white', ply: 30 })
  check('échange en retard: message dédié', out.text, (s) => s.includes('arrange l’adversaire'))
}

// 71. Bon coup : dame sortie trop tôt.
{
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
  const out = explainMoveDetailed('fr', { fen, san: 'Qg4', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 3 })
  check('dame sortie trop tôt: message dédié', out.text, (s) => s.includes('sort très tôt'))
}

// 72. Contexte : tour sur colonne semi-ouverte (niveau avancé).
{
  const fen = '4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'Kf1', bestUci: undefined, bestSan: undefined, beforeCp: 0, afterCp: 0, color: 'white', ply: 30, level: 1300 })
  check('colonne semi-ouverte: message dédié', out.text, (s) => s.includes('semi-ouverte') && s.includes('colonne d'))
}

// 73. Erreur : sous-promotion alors que la dame était possible.
{
  const fen = '4k3/6P1/8/8/8/8/8/4K3 w - - 0 1'
  const out = explainMoveDetailed('fr', { fen, san: 'g8=N', bestSan: 'g8=Q', bestUci: 'g7g8q', beforeCp: 900, afterCp: 300, color: 'white', ply: 40 })
  check('sous-promotion: message dédié', out.text, (s) => s.includes('Sous-promotion') && s.includes('dame'))
}

await server.close()
// Mode strict (application) : pas d'affirmation que la variante du moteur ne montre pas.
{
  const base = { fen: 'k7/8/8/2n5/8/8/8/K3R3 w - - 0 1', san: 'Re4', bestSan: 'Rd1', bestUci: undefined, beforeCp: 500, afterCp: 0, color: 'white', strict: true }
  check('strict: perte non montrée, non annoncée', explainMove('fr', base), (s) => !s.includes('en danger'))
  check('strict: perte montrée par la variante', explainMove('fr', { ...base, replyPv: ['c5e4'] }), (s) => s.includes('en e4, ta tour peut être prise'))

  const opening = { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', san: 'd4', bestSan: 'e4', bestUci: undefined, beforeCp: 30, afterCp: -100, color: 'white', ply: 0, strict: true }
  check('strict: ni roque ni manque d’air au premier coup', explainMove('fr', opening), (s) => !s.includes('roque') && !s.includes('manque d’air'))

  const trade = { fen: 'k7/8/4p3/3p4/4P3/8/8/K7 w - - 0 1', san: 'exd5', bestSan: undefined, bestUci: undefined, beforeCp: 0, afterCp: -300, color: 'white', strict: true, replyPv: ['e6d5'] }
  check('strict: un échange égal n’est pas une perte', explainMove('fr', trade), (s) => !s.includes('perd du matériel'))
}

// Retours d'un joueur : prise d'une pièce défendue, conseils généraux, « pourquoi ».
{
  const defended = { fen: 'k7/8/8/1p6/2n5/4N3/8/K7 w - - 0 1', san: 'Kb1', bestSan: 'Nxc4', bestUci: undefined, beforeCp: 200, afterCp: -200, color: 'white', strict: true, bestPv: ['e3c4', 'b5c4'] }
  const out = explainMove('fr', defended)
  check('pièce défendue : un échange, pas un gain', out, (s) => s.includes('échange') && s.includes('défendu'))
  check('strict : pas de conseil général', out, (s) => !s.includes('Avant'))
  const why = explainMove('fr', { fen: 'k7/8/8/8/8/5N2/8/K6B w - - 0 1', san: 'Kb1', bestSan: 'Kb2', bestUci: undefined, beforeCp: 100, afterCp: -100, color: 'white', strict: true, replyPv: ['a8b8', 'b1c1'] })
  check('erreur sans motif : la suite est montrée', why, (s) => s.includes('L’adversaire peut répondre Rb8') && s.includes('pas de matériel'))
}

// La cause d'une perte : nommée seulement quand la variante du moteur la prouve.
{
  const why = (fen, san, replyPv) => explainMove('fr', { fen, san, bestSan: undefined, bestUci: undefined, beforeCp: 0, afterCp: -400, color: 'white', strict: true, replyPv })
  check('cause : pièce posée en prise', why('k7/8/8/2p5/8/5N2/8/K7 w - - 0 1', 'Nd4', ['c5d4']), (s) => s.includes('La cause : en d4, ton cavalier peut être pris par le pion adverse.') && !s.includes('en danger'))
  check('cause : défenseur retiré', why('k2r4/8/8/8/3B4/5N2/8/K7 w - - 0 1', 'Ne5', ['d8d4']), (s) => s.includes('La cause : ton cavalier quitte la défense de ton fou en d4.'))
  check('cause : menace ignorée, accord au féminin', why('k2r4/8/8/8/3Q4/8/7P/K7 w - - 0 1', 'h3', ['d8d4']), (s) => s.includes('ta dame en d4 était déjà menacée par la tour') && s.includes('ne la met pas') && !s.includes('Ta dame est tombée'))
  check('cause : ligne ouverte', why('k2r4/8/8/8/8/3N4/8/K2R4 w - - 0 1'.replace('K2R4', '3Q3K'), 'Nf4', ['d8d1', 'h1g2']), (s) => s.includes('tu ouvres la ligne entre la tour adverse et ta dame en d1'))
  check('cause : un échange égal n’en est pas une', why('k7/8/4p3/3p4/4P3/8/8/K7 w - - 0 1', 'exd5', ['e6d5']), (s) => !s.includes('La cause'))
}

// Le bilan d'une suite compte la pièce prise par le coup joué.
{
  const out = explainMoveDetailed('fr', { fen: 'k7/8/8/1p6/2n5/4N3/8/K7 w - - 0 1', san: 'Nxc4', bestSan: 'Kb2', bestUci: undefined, beforeCp: 200, afterCp: -200, color: 'white', strict: true, replyPv: ['b5c4'] })
  check('échange égal : aucune perte annoncée', out.text, (s) => s.includes('pas de matériel'))
}

console.log(`${passed} assertions passed, ${failed} failed`)
if (failed > 0) process.exit(1)
