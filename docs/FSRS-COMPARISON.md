# Comparaison du scheduler FSRS avec le scheduler actuel

> **Décision (2026-12-27) : FSRS est activé comme scheduler actif**
> (`buildFsrsReviewQueue`). L'ancien scheduler à intervalles fixes reste disponible
> en shadow (`buildSpacedReviewQueue`) pour la comparaison en CI. Aucune migration
> de données : les cartes FSRS se reconstruisent par rejeu de l'historique
> append-only `TrainingAttempt`. Le rejeu sur données réelles
> (`scripts/replay-fsrs-real.mjs`) reste possible a posteriori.

Date : 2026-12-26. Cette analyse suit la règle de la roadmap : comparer FSRS
avec le scheduler à intervalles fixes sur des fixtures avant toute migration.
Le scheduler actif (`buildSpacedReviewQueue`) n'est pas modifié.

Méthode : `node scripts/analyze-fsrs-comparison.mjs`
- **A)** rejouer des historiques de tentatives identiques dans les deux
  schedulers et mesurer la divergence de la prochaine échéance ;
- **B)** simuler en boucle fermée 5 exercices par profil de joueur sur 90 jours
  (résultats synthétiques, pas des données réelles) :
  `regular` 80 % de réussites indépendantes, `struggling` 40 %,
  `improving` de 50 % à 90 %.

Mapping FSRS utilisé : indépendante → Good, aidée → Hard, solution → Again
(`src/analysis/fsrsShadow.ts`, ts-fsrs MIT, fuzz désactivé pour la reproductibilité).

## A) Divergence sur historiques identiques

| Historique | Actuel | FSRS | Divergence |
|---|---|---|---|
| 1 réussite indépendante | J+1 | J+0 | −1 j |
| 3 réussites (5 j d'écart) | J+3 | J+33 | **+30 j** |
| 2 réussites puis aidé | J+1 | J+16 | **+15 j** |
| Solution affichée | +10 min | +10 min | ~0 |
| 5 réussites puis solution | J+1 | J+1 | 0 |

FSRS allonge fortement les intervalles après des réussites espacées (la
stabilité mémoire croît), alors que le scheduler actuel plafonne à une série
fixe 1/3/7/14/30/60 jours. L'affichage de la solution se comporte pareil dans
les deux (retry court).

Point d'attention : après un exercice **aidé**, FSRS (Hard) garde un intervalle
long (+15 j ici) là où le scheduler actuel revient à J+1. C'est un choix de
politique pédagogique, pas une erreur de calcul.

## B) Charge de travail simulée (révisions sur 90 jours, moyenne de 5 exercices)

| Profil | Actuel | FSRS (aidé=Hard) | FSRS (aidé=Again) |
|---|---|---|---|
| regular | 11,8 | **5,6** | 8,0 |
| struggling | 46,6 | 58,2 | **149,6** ❌ |
| improving | 21,4 | 18,2 | 50,8 ❌ |

- **FSRS (aidé=Hard)** : divisé par deux la charge des joueurs réguliers avec
  des intervalles plus longs, charge quasi identique pour les profils
  intermediate, +25 % de révisions pour les joueurs en difficulté.
- **FSRS (aidé=Again)** : à rejeter — les étapes de relearning répétés
  multiplient les révisions (150/90 j pour un joueur en difficulté).

## Recommandation

1. FSRS avec le mapping **aidé → Hard** est le meilleur candidat : il adapte
   les intervalles à la mémoire démontrée au lieu d'une série fixe.
2. Ne pas migrer le scheduler actif sur la base de simulations synthétiques.
   Prochaine étape : rejouer **les historiques réels** avant activation :
   `node scripts/replay-fsrs-real.mjs <export-tempo.json>` accepte un export de
   sauvegarde Tempo (champ `trainingAttempts`) ou un tableau d'attempts brut,
   et compare les échéances exercise par exercise en local, sans envoyer de
   données.
3. Si la migration est validée sur données réelles, elle ne demande **aucune
   migration de données** : l'historique `TrainingAttempt` est append-only, les
   cartes FSRS se reconstruisent par rejeu. Seule la fonction de file d'attente
   change.
4. Garder le mapping solution → Again (retry court) identique au comportement
   actuel, validé en A).
