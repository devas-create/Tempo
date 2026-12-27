# Consensus des revues indépendantes de finales

## Règles

Le module `src/analysis/endgameReviewConsensus.ts` formalise les règles de décision pour les annotations terrain :

- zéro vote : `pending` ;
- un vote valide : `reviewed`, jamais admissible aux métriques ;
- au moins deux votes de réviseurs distincts avec le même label positif ou négatif : `adjudicated` ;
- désaccord ou présence d'un vote `uncertain` : la position reste `reviewed` et exclue des métriques ;
- un arbitre supplémentaire, distinct des réviseurs initiaux, peut trancher le désaccord avec une justification et un label positif/négatif ;
- seuls les résultats `adjudicated` positifs ou négatifs avec au moins deux réviseurs sont éligibles aux métriques terrain.

Chaque vote et chaque arbitrage doivent comporter une justification d'au moins 20 caractères. Les identifiants de réviseurs sont uniques dans un dossier de décision.

## Limites

Le module vérifie la cohérence des identifiants fournis, mais ne peut pas authentifier les personnes ni prouver leur indépendance. Le processus d'échange doit donc transmettre les positions sans révéler les annotations précédentes, et recueillir les votes séparément. Une même personne ne doit pas se présenter sous plusieurs identifiants.

Ce module constitue le contrat métier et ses tests automatisés. Il ne prétend pas encore fournir dans l'interface Tempo un flux complet d'export aveugle, d'import des seconds avis et d'arbitrage. Ces étapes doivent être intégrées avant que les annotations du laboratoire local puissent alimenter des métriques terrain.

## Vérification

`npm run test:endgame-review-consensus` teste les cas pending, revue simple, accord positif/négatif, désaccord, arbitrage, incertitude, doublons d'identité et justifications invalides. Ces tests sont des scénarios synthétiques, pas une mesure de précision échiquéenne.
