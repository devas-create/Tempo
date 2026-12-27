# Contrat du corpus terrain des finales

## Objectif

`src/analysis/endgameFieldCorpus.json` est réservé aux positions provenant de parties Chess.com et annotées manuellement. Il est volontairement vide au départ : aucune position ni annotation réelle n'est inventée pour remplir le jeu de données.

Ce corpus reste séparé de `endgameReferenceCorpus.json`, qui contient uniquement des FEN synthétiques de régression.

## Format d'un enregistrement

Chaque entrée doit contenir :

- `id` : identifiant stable, sans donnée personnelle ;
- `source` : actuellement `chesscom` ;
- `gameFingerprint` : empreinte SHA-256 de l'identifiant de partie, jamais le pseudo du joueur ou une URL ;
- `ply` et `fen` : demi-coup et position exacte à auditer ;
- `theme`, `side`, `label` : diagnostic candidat, camp concerné et annotation `positive`, `negative` ou `uncertain` ;
- `rationale` : justification échiquéenne concrète ;
- `reviewStatus` et `reviewerCount` : état et nombre de réviseurs.

## Règle d'éligibilité des métriques

Une position n'entre dans les métriques terrain que si :

1. tous les champs passent la validation ;
2. le statut est `adjudicated` ;
3. au moins deux réviseurs l'ont examinée ;
4. le label est `positive` ou `negative`.

Les labels `uncertain`, les annotations `pending` et les annotations seulement `reviewed` restent hors des métriques. Ils peuvent être conservés pour arbitrage ultérieur. Une annotation négative est indispensable pour mesurer les faux positifs ; les seuls exemples positifs ne suffisent pas.

## Confidentialité et provenance

Ne pas committer de PGN complet, pseudo Chess.com, URL de profil ou identifiant de compte. Les parties brutes restent dans les données locales de l'utilisateur. Le fingerprint doit être calculé hors dépôt à partir de l'identifiant de partie, avec SHA-256. Le demi-coup et la FEN suffisent à retrouver la position dans le jeu de données local, sous réserve que la partie source soit conservée par l'utilisateur.

## Vérification

`npm run test:endgame-field-corpus` valide les enregistrements, les FEN, les identifiants uniques et les règles d'éligibilité. Les exemples inclus dans le test sont des données de test artificielles et ne sont jamais ajoutés au corpus terrain.
