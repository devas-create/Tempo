# Tablebases de finales — choix d'intégration

Date : 2026-12-27.

## Décision

Intégration **optionnelle en ligne avec cache local** (API tablebase de Lichess,
`https://tablebase.lichess.ovh/standard`), activable dans les Réglages
(`tablebaseOnline`, **désactivé par défaut**).

Les **fichiers Syzygy locaux** restent la cible long terme pour préserver
strictement le local-first, mais la source de fichiers directe était
indisponible (502) au moment du choix et les volumes (3-4 pièces ≈ hundreds de
Mo à ~1 Go, 5 pièces = plusieurs Go) complexifient l'intégration.

## Garde-fous

- **Aucune requête réseau** tant que le réglage n'est pas activé.
- Résultats **mis en cache local** (`tempo.tablebase-cache`) et réutilisables
  **hors ligne**.
- En cas d'échec réseau ou de réponse invalide : `null`, jamais de valeur
  inventée.
- L'API renvoie `category`/`dtz` **du camp au trait** ; le module normalise aussi
  en **point de vue Blancs** (`whiteCategory`, `whiteDtz`) pour rester cohérent
  avec les evaluations en centipions.
- Résultats attachés aux positions de finales relues (`EndgameFieldCandidate`)
  et inclus dans les exports du corpus.

## Tests

`scripts/test-tablebase.mjs` (fetch mocké) : FEN invalide, opt-in respecté,
normalisation des points de vue, cache hors ligne, échecs réseau/HTTP/JSON.
