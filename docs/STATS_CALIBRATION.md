# Calibration et limites des stats joueur

Date : 2026-12-27.

## Principe

Les scores de domaines sont **descriptifs**, pas des notes de compétence étalonnées
ni un Elo. Une absence de données exploitables produit `null`, jamais un score
inventé (plus de repli sur la moyenne générale ou 50).

## Formules et constantes

- **Précision (`accuracy`)** : moyenne des précisions de partie. Précision de partie =
  moyenne des coups valides de `accuracyFromDrop(perte en chances de gain)`, avec la
  formule `103.1668 * exp(-0.04354 * dropWp) - 3.1669` bornée à [0, 100]. Les coups
  sans évaluation finie sont exclus.
- **Domaines** (`opening`, `middlegame`, `endgame`) : phase déduite du matériel (repli
  temporel sur les anciennes analyses sans FEN), score = précision moyenne des coups
  de la phase.
- **antiblunder** : part de demi-coups sans gaffe (plies de gaffe dédupliqués).
- **conversion** : part des positions gagnantes (wp ≥ 80) conservées avec perte < 5 wp.
- **recovery** : précision du coup qui suit une perte ≥ 10 wp.
- **consistency** : `100 - écart-type(des pertes) * 6`, borné. Heuristique interne :
  le facteur 6 est arbitraire et **ne mesure pas une compétence**.
- **tactics** : `null` tant qu'aucun détecteur dédié global n'existe.
- **Ratings de domaines** (`estimateSkillRatings`) : ancrage sur le classement rapide,
  delta = `(score - moyenne des domaines observés) * 8`, borné [400, 3000]. Facteur 8
  arbitraire, estimation interne.
- **opponentAccuracy** : uniquement si l'analyse des deux camps (`allMoves`) existe.

## Garde-fous d'échantillon

- `worstDomains` : 20 observations minimum.
- Profil joueur : fenêtres de 10 parties, 5 parties et 20 positions minimum par
  fenêtre, seuil de changement 5 points, sinon `insufficient`.
- Radar/classement du Bilan : `sampleSize > 0` et score non null.
- Diagnostics tactiques : 8 occasions et 5 parties minimum ; « récurrent » = 3
  manquées sur 3 parties avec taux ≥ 25 %.
- Stats de temps : pas de pourcentage sous 30 coups.

## Limites connues

- Heuristiques non calibrées sur de grandes bases de joueurs.
- `tactics` non mesuré ; `consistency` non assimilé à une compétence.
- Les scores de domaines différents ne sont pas comparables entre eux.

## Vérification

`scripts/test-metrics-invariants.mjs` vérifie les invariants : scores nuls ou bornés
à [0, 100], `sampleSize` entiers positifs, précision null ou finie, jamais de NaN,
aucun score inventé sans données.
