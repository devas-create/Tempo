# Corpus de référence — statistiques des finales de tours

Ce corpus ajoute une première stratification des positions de finales de tours afin de tester les faits mesurables avant toute statistique stratégique.

## Couverture initiale

| Famille | Cas | Ce qui est vérifié |
|---|---:|---|
| Pion passé et placement de la tour | positif | pion passé et tour derrière son pion |
| Pion passé et placement de la tour | négatif proche | pion adverse qui empêche le statut de pion passé |
| Activité géométrique de la tour | positif | colonne ouverte |
| Activité géométrique de la tour | positif | colonne semi-ouverte et colonne ouverte |
| Candidat Lucena | ambigu | géométrie uniquement ; motif non adjudiqué |
| Candidat Philidor | ambigu | géométrie uniquement ; motif non adjudiqué |

## Règles d'interprétation

- Les étiquettes Lucena et Philidor indiquent des positions candidates à examiner, pas une reconnaissance du motif.
- Les assertions automatisées portent uniquement sur les faits géométriques produits par `analyzeRookEndgame`.
- Ce corpus synthétique n'est pas une mesure de précision terrain et ne permet pas de publier un taux de réussite du détecteur.
- Les cas ambigus restent exclus de toute statistique de reconnaissance jusqu'à une adjudication indépendante avec analyse de la position et du trait.
- Les résultats futurs devront séparer couverture, précision, rappel, faux positifs et faux négatifs par famille, sans agréger les candidats ambigus aux positifs confirmés.

## Exécution

`npm run test:rook-endgame-corpus`
