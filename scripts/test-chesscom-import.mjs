import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

let checks = 0
const equal = (actual, expected, message) => {
  checks += 1
  assert.deepEqual(actual, expected, message)
}
const check = (condition, message) => {
  checks += 1
  assert.ok(condition, message)
}
const originalFetch = globalThis.fetch

function response(payload, ok = true, status = 200) {
  return { ok, status, json: async () => payload }
}

function game(url, end_time, overrides = {}) {
  return {
    url,
    pgn: '[Event "Test"]\n\n1. e4 e5 *',
    end_time,
    time_class: 'rapid',
    white: { username: 'Player', result: 'win', rating: 1200 },
    black: { username: 'Opponent', result: 'resigned', rating: 1250 },
    ...overrides,
  }
}

try {
  const { fetchRecentGames } = await server.ssrLoadModule('/src/chess/chesscom.ts')

  // Validation locale : aucune requête réseau pour une entrée invalide.
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return response({ archives: [] })
  }
  await assert.rejects(() => fetchRecentGames('  ', 5), /username is required/)
  checks += 1
  await assert.rejects(() => fetchRecentGames('player', 0), /positive integer/)
  checks += 1
  await assert.rejects(() => fetchRecentGames('player', 1.5), /positive integer/)
  checks += 1
  equal(calls, 0, 'les paramètres invalides ne doivent déclencher aucun appel réseau')

  // Réponses d'archives mal formées et erreurs HTTP explicites.
  globalThis.fetch = async () => response({ archives: 'not-an-array' })
  await assert.rejects(() => fetchRecentGames('player', 5), /invalid response/)
  checks += 1
  globalThis.fetch = async () => response({}, false, 503)
  await assert.rejects(() => fetchRecentGames('player', 5), /HTTP 503/)
  checks += 1

  // Les parties sont filtrées par pseudo et cadence, validées, dédupliquées et triées.
  const callsByUrl = []
  const archivesUrl = 'https://api.chess.com/pub/player/player/games/archives'
  const newest = 'https://api.chess.com/pub/player/player/games/2026/02'
  const older = 'https://api.chess.com/pub/player/player/games/2026/01'
  const archivePayload = {
    [archivesUrl]: response({ archives: [older, newest] }),
    [newest]: response({ games: [
      game('game-4', 400),
      game('game-3', 300, { white: { username: 'OPPONENT', result: 'win' }, black: { username: 'PLAYER', result: 'resigned' } }),
      game('game-2', 200),
      game('foreign-game', 500, { white: { username: 'SomeoneElse', result: 'win' } }),
      game('blitz-game', 600, { time_class: 'blitz' }),
      game('empty-pgn', 700, { pgn: '   ' }),
      { ...game('invalid-date', 800), end_time: Number.NaN },
      game('game-2', 200),
    ] }),
    [older]: response({ games: [
      game('game-1', 100),
      game('game-0', 50),
    ] }),
  }
  globalThis.fetch = async (url) => {
    callsByUrl.push(String(url))
    return archivePayload[String(url)] ?? response({}, false, 404)
  }
  const recent = await fetchRecentGames(' Player ', 3)
  equal(recent.map((item) => item.url), ['game-2', 'game-3', 'game-4'], 'les parties retournées doivent être les trois plus récentes, triées et sans doublon')
  check(recent.every((item) => item.white.username.toLowerCase() === 'player' || item.black.username.toLowerCase() === 'player'), 'chaque partie doit réellement contenir le joueur demandé')
  check(recent.every((item) => item.time_class === 'rapid'), 'seules les parties rapides doivent être retenues')
  check(callsByUrl[0] === archivesUrl && callsByUrl[1] === newest, 'les archives doivent être consultées de la plus récente à la plus ancienne')

  // Le mode demandé est respecté et le pseudo est encodé dans l'URL.
  let requestedUrl = ''
  globalThis.fetch = async (url) => {
    requestedUrl = String(url)
    return response({ archives: [] })
  }
  equal(await fetchRecentGames('My Name', 2, 'blitz'), [], 'une archive vide doit produire une liste vide')
  check(requestedUrl.endsWith('/my%20name/games/archives'), 'le pseudo doit être normalisé et encodé dans l’URL')

  // Une archive mensuelle inaccessible ou illisible ne doit pas faire échouer les autres.
  globalThis.fetch = async (url) => {
    if (String(url) === archivesUrl) return response({ archives: [older, newest] })
    if (String(url) === newest) return response({}, false, 502)
    if (String(url) === older) return response({ games: [game('fallback-game', 123)] })
    return response({})
  }
  const fallback = await fetchRecentGames('player', 5)
  equal(fallback.map((item) => item.url), ['fallback-game'], 'une archive mensuelle indisponible ne doit pas empêcher de récupérer les autres')

  // Une réponse JSON mensuelle invalide est également ignorée proprement.
  globalThis.fetch = async (url) => {
    if (String(url) === archivesUrl) return response({ archives: [older, newest] })
    if (String(url) === newest) return { ok: true, json: async () => { throw new Error('invalid JSON') } }
    return response({ games: [game('valid-after-invalid', 456)] })
  }
  const afterInvalid = await fetchRecentGames('player', 5)
  equal(afterInvalid.map((item) => item.url), ['valid-after-invalid'], 'un mois illisible ne doit pas bloquer les archives suivantes')

  // Multi-cadences : chaque cadence demandée reçoit son quota, sans mélanger les quotas.
  globalThis.fetch = async (url) => {
    if (String(url) === archivesUrl) return response({ archives: [older, newest] })
    if (String(url) === newest) return response({ games: [
      game('blitz-2', 610, { time_class: 'blitz' }),
      game('bullet-1', 620, { time_class: 'bullet' }),
      game('blitz-1', 600, { time_class: 'blitz' }),
      game('rapid-2', 400),
      game('rapid-1', 300),
    ] })
    if (String(url) === older) return response({ games: [
      game('bullet-0', 100, { time_class: 'bullet' }),
      game('blitz-0', 90, { time_class: 'blitz' }),
    ] })
    return response({})
  }
  const multi = await fetchRecentGames('player', 2, ['rapid', 'blitz', 'bullet'])
  equal(multi.map((item) => item.url), ['bullet-0', 'rapid-1', 'rapid-2', 'blitz-1', 'blitz-2', 'bullet-1'], 'chaque cadence renvoie ses deux parties les plus récentes, toutes cadences confondues et triées')
  check(multi.filter((item) => item.time_class === 'rapid').length === 2
    && multi.filter((item) => item.time_class === 'blitz').length === 2
    && multi.filter((item) => item.time_class === 'bullet').length === 2, 'le quota de deux parties par cadence est respecté')
  const blitzOnly = await fetchRecentGames('player', 1, ['blitz'])
  equal(blitzOnly.map((item) => item.url), ['blitz-2'], 'une seule cadence en tableau reste filtrée sur cette cadence')

  // Historique complet : variantes écartées, nouvelles tentatives, mois manquants et cache.
  const { fetchHistory } = await server.ssrLoadModule('/src/chess/chesscom.ts')
  const { isMonthSettled } = await server.ssrLoadModule('/src/data/monthCache.ts')
  equal(isMonthSettled(older, Date.UTC(2026, 1, 1, 12)), false, 'un mois à peine terminé peut encore changer')
  equal(isMonthSettled(older, Date.UTC(2026, 1, 4)), true, 'un mois terminé depuis plus de deux jours est définitif')

  const store = new Map()
  const cache = { get: async (url) => store.get(url), put: async (record) => { store.set(record.url, record) }, clear: async () => store.clear() }
  const requests = []
  let newestFailures = 1
  let newestDown = false
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    if (String(url) === archivesUrl) return response({ archives: [older, newest] })
    if (String(url) === newest) {
      if (newestDown || newestFailures-- > 0) return response({}, false, 429)
      return response({ games: [game('standard', 200), game('960', 201, { rules: 'chess960' }), game('setup', 202, { pgn: '[SetUp "1"]\n\n1. e4 *' })] })
    }
    return response({ games: [game('old', 100, { time_class: 'daily' })] })
  }
  const history = await fetchHistory('player', { cache, retryDelayMs: 0 })
  equal(history.games.map((item) => item.url), ['old', 'standard'], 'tout l’historique standard, toutes cadences, sans variantes')
  equal(history.missing, [], 'une limite de débit passagère est rattrapée')

  requests.length = 0
  store.get(newest).fetchedAt = 0
  newestDown = true
  const degraded = await fetchHistory('player', { cache, retryDelayMs: 0 })
  check(!requests.includes(older), 'un mois définitif en cache n’est pas retéléchargé')
  equal(degraded.games.map((item) => item.url), ['old', 'standard'], 'la dernière copie connue reste disponible')
  equal(degraded.missing, ['2026/02'], 'un mois non actualisé est signalé')

  requests.length = 0
  await fetchRecentGames('player', 5, 'bullet', { cache, retryDelayMs: 0, maxMonths: 1 })
  check(!requests.includes(older), 'la mise à jour automatique ne remonte pas au-delà de la limite')

  console.log(`Chess.com import regression checks: ${checks} assertions passed`)
} finally {
  globalThis.fetch = originalFetch
  await server.close()
}
