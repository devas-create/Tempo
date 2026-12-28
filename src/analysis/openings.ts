import { Chess } from 'chess.js'
import { ecoOpeningRows } from './openings-eco'
import type { Lang } from '../i18n'
import type { AnalyzedGame } from '../data/games'

type L = Record<Lang, string>

/**
 * Livre d'ouvertures : séquences SAN exactes des premiers coups.
 * La correspondance la plus longue gagne ; les entrées courtes servent de repli
 * pour les variantes non listées. Chaque séquence est vérifiée légale par la
 * suite de tests (scripts/test-openings.mjs).
 */
export interface OpeningEntry {
  sans: string[]
  eco?: string
  name: L
}

/** Fenêtre observée : les 20 demi-coups (10 coups) comptent comme ouverture. */
export const OPENING_PLIES = 20

export const openingBook: OpeningEntry[] = [
  // Partie ouverte : 1.e4 e5
  { sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'], eco: 'C60', name: { fr: 'Partie espagnole', en: 'Ruy Lopez' } },
  { sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], eco: 'C50', name: { fr: 'Partie italienne', en: 'Italian Game' } },
  { sans: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'], eco: 'C44', name: { fr: 'Partie écossaise', en: 'Scotch Game' } },
  { sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'], eco: 'C47', name: { fr: 'Partie des quatre cavaliers', en: 'Four Knights Game' } },
  { sans: ['e4', 'e5', 'Nf3', 'Nf6'], eco: 'C42', name: { fr: 'Défense russe', en: 'Petrov’s Defence' } },
  { sans: ['e4', 'e5', 'Nc3'], eco: 'C25', name: { fr: 'Ouverture viennoise', en: 'Vienna Game' } },
  { sans: ['e4', 'e5', 'f4'], eco: 'C30', name: { fr: 'Gambit du roi', en: 'King’s Gambit' } },
  { sans: ['e4', 'e5', 'Bc4'], eco: 'C23', name: { fr: 'Ouverture du fou', en: 'Bishop’s Opening' } },
  { sans: ['e4', 'e5'], eco: 'C20', name: { fr: 'Partie ouverte', en: 'Open Game' } },
  // Sicilienne : 1.e4 c5
  { sans: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'], eco: 'B90', name: { fr: 'Sicilienne, Najdorf', en: 'Sicilian, Najdorf' } },
  { sans: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'], eco: 'B70', name: { fr: 'Sicilienne, Dragon', en: 'Sicilian, Dragon' } },
  { sans: ['e4', 'c5', 'Nf3', 'e6'], eco: 'B40', name: { fr: 'Sicilienne, 2...e6', en: 'Sicilian, 2...e6' } },
  { sans: ['e4', 'c5', 'Nf3', 'Nc6'], eco: 'B30', name: { fr: 'Sicilienne, 2...Cc6', en: 'Sicilian, 2...Nc6' } },
  { sans: ['e4', 'c5', 'Nc3'], eco: 'B23', name: { fr: 'Sicilienne fermée', en: 'Closed Sicilian' } },
  { sans: ['e4', 'c5', 'c3'], eco: 'B22', name: { fr: 'Sicilienne, Alapine', en: 'Sicilian, Alapin' } },
  { sans: ['e4', 'c5'], eco: 'B20', name: { fr: 'Défense sicilienne', en: 'Sicilian Defence' } },
  // Autres réponses à 1.e4
  { sans: ['e4', 'e6'], eco: 'C00', name: { fr: 'Défense française', en: 'French Defence' } },
  { sans: ['e4', 'c6'], eco: 'B10', name: { fr: 'Défense caro-kann', en: 'Caro-Kann Defence' } },
  { sans: ['e4', 'd5'], eco: 'B01', name: { fr: 'Défense scandinave', en: 'Scandinavian Defence' } },
  { sans: ['e4', 'Nf6'], eco: 'B02', name: { fr: 'Défense Alekhine', en: 'Alekhine’s Defence' } },
  { sans: ['e4', 'd6'], eco: 'B07', name: { fr: 'Défense pirc', en: 'Pirc Defence' } },
  { sans: ['e4', 'g6'], eco: 'B06', name: { fr: 'Défense moderne', en: 'Modern Defence' } },
  // 1.d4 d5
  { sans: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4'], eco: 'D02', name: { fr: 'Système london', en: 'London System' } },
  { sans: ['d4', 'd5', 'c4', 'e6'], eco: 'D30', name: { fr: 'Gambit dame refusé', en: 'Queen’s Gambit Declined' } },
  { sans: ['d4', 'd5', 'c4', 'c6'], eco: 'D10', name: { fr: 'Défense slave', en: 'Slav Defence' } },
  { sans: ['d4', 'd5', 'c4', 'dxc4'], eco: 'D20', name: { fr: 'Gambit dame accepté', en: 'Queen’s Gambit Accepted' } },
  { sans: ['d4', 'd5', 'c4'], eco: 'D06', name: { fr: 'Gambit dame', en: 'Queen’s Gambit' } },
  { sans: ['d4', 'd5'], eco: 'D02', name: { fr: 'Partie fermée', en: 'Closed Game' } },
  // Indiennes : 1.d4 Cf6
  { sans: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'], eco: 'E20', name: { fr: 'Nimzo-indienne', en: 'Nimzo-Indian' } },
  { sans: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'], eco: 'E12', name: { fr: 'Indienne de la reine', en: 'Queen’s Indian' } },
  { sans: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'], eco: 'D80', name: { fr: 'Défense grünfeld', en: 'Grünfeld Defence' } },
  { sans: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7'], eco: 'E60', name: { fr: 'Indienne du roi', en: 'King’s Indian' } },
  { sans: ['d4', 'Nf6', 'c4', 'c5'], eco: 'A43', name: { fr: 'Défense benoni', en: 'Benoni Defence' } },
  { sans: ['d4', 'Nf6', 'c4', 'e5'], eco: 'A51', name: { fr: 'Gambit Budapest', en: 'Budapest Gambit' } },
  { sans: ['d4', 'Nf6', 'Bf4'], eco: 'A45', name: { fr: 'Système london', en: 'London System' } },
  { sans: ['d4', 'Nf6', 'c4'], eco: 'E00', name: { fr: 'Partie indienne', en: 'Indian Game' } },
  { sans: ['d4', 'f5'], eco: 'A80', name: { fr: 'Défense hollandaise', en: 'Dutch Defence' } },
  { sans: ['d4'], eco: 'A40', name: { fr: 'Ouverture de pion dame', en: 'Queen’s Pawn Game' } },
  // Flancs
  { sans: ['c4', 'e5'], eco: 'A20', name: { fr: 'Anglaise, sicilienne inversée', en: 'English, Reversed Sicilian' } },
  { sans: ['c4'], eco: 'A10', name: { fr: 'Ouverture anglaise', en: 'English Opening' } },
  { sans: ['Nf3', 'd5', 'c4'], eco: 'A05', name: { fr: 'Ouverture réti', en: 'Réti Opening' } },
  { sans: ['Nf3'], eco: 'A04', name: { fr: 'Ouverture réti', en: 'Réti Opening' } },
  { sans: ['f4'], eco: 'A02', name: { fr: 'Ouverture bird', en: 'Bird’s Opening' } },
  { sans: ['g3'], eco: 'A00', name: { fr: 'Fianchetto du roi', en: 'King’s Fianchetto' } },
  { sans: ['b3'], eco: 'A01', name: { fr: 'Ouverture larsen', en: 'Larsen’s Opening' } },
  { sans: ['e3'], eco: 'A00', name: { fr: 'Ouverture Van ’t Kruijs', en: 'Van ’t Kruijs Opening' } },
]

// Complete offline ECO catalog (Lichess CC0 data). The hand-curated entries
// above stay first so their French display names take precedence on exact ties.
const knownOpeningLines = new Set(openingBook.map((entry) => entry.sans.join(' ')))
for (const row of ecoOpeningRows) {
  try {
    const chess = new Chess()
    chess.loadPgn(row.pgn)
    const sans = chess.history()
    const lineKey = sans.join(' ')
    if (!sans.length || sans.length > OPENING_PLIES || knownOpeningLines.has(lineKey)) continue
    knownOpeningLines.add(lineKey)
    openingBook.push({
      sans,
      eco: row.eco,
      name: { fr: row.name, en: row.name },
    })
  } catch {
    // Invalid upstream rows are skipped rather than breaking opening analysis.
  }
}

/**
 * Identifie une ouverture par la position atteinte, pas uniquement par l'ordre
 * exact des coups. La prise en passant n'est conservée que si une capture
 * en passant légale existe : une cible FEN non capturable ne change pas la
 * position échiquéenne et ne doit pas bloquer une transposition.
 */
function positionKey(chess: Chess): string {
  const fields = chess.fen().split(' ')
  const hasLegalEnPassant = chess.moves({ verbose: true }).some((move) => move.flags.includes('e'))
  if (!hasLegalEnPassant) fields[3] = '-'
  return fields.slice(0, 4).join(' ')
}

const openingPositions = new Map<string, OpeningEntry[]>()
for (const entry of openingBook) {
  try {
    const chess = new Chess()
    for (const san of entry.sans) chess.move(san)
    const key = positionKey(chess)
    const matches = openingPositions.get(key) ?? []
    matches.push(entry)
    openingPositions.set(key, matches)
  } catch {
    // Une entrée invalide ne doit pas empêcher le chargement du livre.
  }
}

/** Retourne la meilleure ouverture reconnue, y compris par transposition. */
export function detectOpening(sans: string[]): OpeningEntry | null {
  const chess = new Chess()
  let best: OpeningEntry | null = null
  for (const san of sans) {
    try {
      chess.move(san)
    } catch {
      break
    }
    const matches = openingPositions.get(positionKey(chess))
    if (!matches) continue
    for (const entry of matches) {
      if (!best || entry.sans.length > best.sans.length) best = entry
    }
  }
  return best
}

const gameSans = (game: AnalyzedGame): string[] => {
  if (game.allSans?.length) return game.allSans
  return (game.moves ?? []).map((m) => m.san)
}

export interface OpeningWorstError {
  gameId: string
  ply: number
  san: string
  bestSan?: string
  category: import('../chess/parse').ErrorCategory
  lossCp: number
}

export interface OpeningReport {
  key: string
  eco?: string
  name: L
  games: number
  wins: number
  draws: number
  losses: number
  errors: number
  blunders: number
  errorRate: number
  worst?: OpeningWorstError
}

/**
 * Regroupe les parties analysées par ouverture (détection sur les premiers coups)
 * et comptabilise les erreurs du joueur dans la fenêtre d'ouverture.
 * Les parties sans coups identifiables sont ignorées.
 */
export function buildOpeningReport(games: AnalyzedGame[]): OpeningReport[] {
  const map = new Map<string, OpeningReport>()
  for (const game of games) {
    const sans = gameSans(game)
    if (sans.length < 2) continue
    const entry = detectOpening(sans)
    if (!entry) continue
    const key = entry.eco ? `${entry.eco}|${entry.name.fr}` : entry.name.fr
    let report = map.get(key)
    if (!report) {
      report = {
        key,
        eco: entry.eco,
        name: entry.name,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        errors: 0,
        blunders: 0,
        errorRate: 0,
      }
      map.set(key, report)
    }
    report.games += 1
    if (game.result === 'win') report.wins += 1
    else if (game.result === 'draw') report.draws += 1
    else report.losses += 1
    const playerErrors = game.errors.filter((error) => error.ply < OPENING_PLIES)
    report.errors += playerErrors.length
    for (const error of playerErrors) {
      if (error.category === 'blunder') report.blunders += 1
      if (!report.worst || error.lossCp > report.worst.lossCp) {
        report.worst = {
          gameId: game.id,
          ply: error.ply,
          san: error.san,
          bestSan: error.bestSan,
          category: error.category,
          lossCp: error.lossCp,
        }
      }
    }
  }
  const reports = [...map.values()]
  for (const report of reports) {
    report.errorRate = report.games > 0 ? report.errors / report.games : 0
  }
  return reports.sort((a, b) => b.games - a.games)
}
