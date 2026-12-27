# Intervalles d'incertitude des métriques de décisions

## Objectif

Les coups d'une même partie ne sont pas des observations indépendantes. Les intervalles d'incertitude des métriques V2 doivent donc rééchantillonner des parties entières, jamais des demi-coups isolés.

## Méthode actuelle

- Bootstrap percentile à 95 %, 2 000 réplications.
- Unité de rééchantillonnage : partie distincte.
- Graine déterministe dérivée des identifiants de parties : mêmes données = mêmes intervalles.
- Perte moyenne : moyenne des moyennes par partie, chaque partie ayant le même poids.
- Taux d'erreurs : total des erreurs divisé par total des décisions évaluées dans chaque échantillon de parties, multiplié par 100.
- Les parties sans décision évaluée sont exclues de l'échantillon du taux concerné.
- En dessous de 20 parties exploitables, l'intervalle est `null`, pas remplacé par zéro ou une estimation artificielle.

## Interprétation et limites

Ces intervalles décrivent l'incertitude d'échantillonnage liée aux parties observées. Ils ne mesurent pas la fiabilité des détecteurs, ne corrigent pas les biais de sélection des parties et ne compensent pas des analyses moteur hétérogènes.

Le bootstrap percentile est une approximation. Les intervalles ne doivent pas être interprétés comme une preuve de causalité, un niveau Elo ou une comparaison directe avec d'autres joueurs. La qualité des évaluations et la représentativité de l'historique restent des conditions préalables.

## Validation

`scripts/test-metrics-v2-bootstrap.mjs` vérifie le seuil de couverture, la reproductibilité, les bornes et l'absence d'intervalles lorsque les évaluations sont indisponibles. Les tests utilisent des données synthétiques : ils valident le calcul, pas la précision statistique sur des parties réelles.
