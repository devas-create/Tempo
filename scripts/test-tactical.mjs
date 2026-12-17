import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
})

try {
  const patterns = await server.ssrLoadModule('/src/analysis/tacticalPatterns.ts')
  const themes = await server.ssrLoadModule('/src/analysis/tacticalThemes.ts')
  const pins = await server.ssrLoadModule('/src/analysis/tacticalPins.ts')

  // Validation UCI : coup légal accepté, format invalide et coup illégal refusés.
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  assert.ok(patterns.playUci(start, 'e2e4'), 'un coup légal doit être accepté')
  assert.equal(patterns.playUci(start, 'e2e4extra'), null, 'un suffixe UCI invalide doit être refusé')
  assert.equal(patterns.playUci(start, 'e2e5'), null, 'un déplacement illégal doit être refusé')

  // Mat du berger inversé (mat en deux coups) : la dame termine en h4.
  const foolsMateBefore = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2'
  assert.equal(patterns.detectMateAfterMove(foolsMateBefore, 'd8h4'), true)
  assert.equal(patterns.detectMateAfterMove(foolsMateBefore, 'd8h5'), false)

  // Promotion légale et rejet d'une promotion sans suffixe.
  const promotionPosition = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'
  assert.equal(patterns.detectPromotionAfterMove(promotionPosition, 'a7a8q'), true)
  assert.equal(patterns.detectPromotionAfterMove(promotionPosition, 'a7a8'), false)

  // Fourchette : le cavalier donne échec au roi e5 tout en attaquant la dame f6.
  const forkPosition = '8/8/1N6/4kq2/8/8/8/K7 w - - 0 1'
  const fork = themes.detectForkAfterMove(forkPosition, 'b6d7')
  assert.ok(fork, 'la fourchette doit être détectée')
  assert.ok(fork.targets.includes('e5'), 'le roi doit être une cible')
  assert.ok(fork.targets.includes('f6'), 'la dame doit être une cible')

  // Clouage absolu : le fou b5 immobilise le cavalier c6 devant le roi e8.
  const pinPosition = '4k3/8/2n5/8/2B5/8/8/4K3 w - - 0 1'
  const pin = pins.detectPinsAfterMove(pinPosition, 'c4b5')
  assert.ok(pin.some((item) => item.pinner === 'b5' && item.pinned === 'c6' && item.target === 'e8' && item.pinType === 'absolute'))

  // Attaque à la découverte : le cavalier quitte a2 et libère la tour a1 contre la dame a8.
  const discoveredPosition = 'q3k3/8/8/8/8/8/N7/R3K3 w - - 0 1'
  const discovered = patterns.detectDiscoveredAttackAfterMove(discoveredPosition, 'a2b4')
  assert.ok(discovered, 'l’attaque à la découverte doit être détectée')
  assert.ok(discovered.targets.includes('a8'))

  console.log('Tactical regression checks: 9 assertions passed')
} finally {
  await server.close()
}
