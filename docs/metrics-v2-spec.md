# Tempo Metrics V2 — contrat de mesure

Statut : proposition de conception, à implémenter progressivement sur `refactor/metrics-v2`.
Objectif : des indicateurs interprétables, comparables et accompagnés de leur niveau de preuve.

## Principes non négociables

1. Une métrique décrit une seule chose. Ne pas mélanger qualité du coup, résultat de la partie et niveau Elo.
2. Toute valeur publiée expose son dénominateur, ses parties distinctes et sa couverture d'analyse.
3. Une absence d'observation vaut `null`, jamais zéro ni une note neutre inventée.
4. Les demi-coups d'une même partie sont corrélés : l'unité de rééchantillonnage et de comparaison est la partie, pas le coup.
5. Les analyses ne sont comparables que si moteur, paramètres et profondeur sont suffisamment homogènes, ou si leurs écarts ont été calibrés.
6. Aucun score de domaine ne devient un Elo sans validation sur une population de référence indépendante.
7. Les seuils doivent être versionnés et testés sur un corpus annoté ; ils ne sont pas des vérités universelles.

## Contrat commun

Chaque indicateur V2 devra pouvoir fournir :

- `value` : valeur brute, ou `null` ;
- `numerator` et `denominator` lorsque cela a un sens ;
- `gamesCount` : nombre de parties distinctes ;
- `observationsCount` : nombre d'occasions/positions valides ;
- `coverage` : part des décisions attendues effectivement analysées ;
- `reliability` : `insufficient | preliminary | supported` ;
- `methodVersion` : version de la définition ;
- les paramètres d'analyse pertinents (moteur, profondeur/profil).

La fiabilité sera estimée au niveau des parties (bootstrap par partie ou modèle hiérarchique), jamais en traitant chaque demi-coup comme indépendant. Les seuils de fiabilité seront calibrés sur des simulations et un corpus de référence avant affichage.

## Décisions sur les indicateurs

### Qualité des décisions

**Précision** — conserver comme résumé descriptif de la perte de chances de gain par décision. Ne pas l'appeler niveau de jeu. Agréger d'abord par partie, puis entre parties ; afficher la dispersion et la couverture. Les analyses hétérogènes doivent être séparées ou recalibrées. La formule actuelle de Tempo est une formule propriétaire inspirée de l'approche Lichess, pas une reproduction exacte de Lichess.

**Perte moyenne** — ajouter la perte moyenne en points de probabilité de gain (WP) par décision valide. C'est plus interprétable que la seule note transformée. Publier médiane et quantiles en complément pour limiter l'effet des grosses erreurs.

**Erreurs graves** — remplacer « antigaffe » par un taux d'erreurs graves pour 100 décisions analysées. Le numérateur compte les décisions distinctes classées graves ; le dénominateur compte les décisions du joueur ayant une évaluation exploitable. Dédupliquer par partie et demi-coup. Les seuils de classification doivent être liés à la perte WP et à la politique d'analyse, pas uniquement aux centipions.

### Maîtrise des positions

**Ouverture / milieu / finale** — ne plus classifier avec le seul numéro de demi-coup et un seuil matériel. Construire un classifieur de phase à partir de la position : matériel, dames, pièces restantes, rois et structure de pions. Prévoir une classe « transition / indéterminée ». Valider le classifieur sur des positions annotées par des joueurs compétents. La précision par phase ne sera publiée que si la classification et la couverture sont suffisantes.

**Conversion** — distinguer trois mesures :
- conservation d'un avantage : décisions prises pendant un épisode d'avantage décisif qui ne font pas tomber la position sous le seuil de maintien ;
- conversion de partie : résultat gagné parmi les parties où le joueur a obtenu un épisode d'avantage décisif ;
- avantage gâché : partie où cet épisode est perdu avant le résultat.

Un épisode d'avantage est une séquence de positions contiguës, avec hystérésis (seuil d'entrée et seuil de sortie distincts) afin de ne pas compter chaque coup comme une nouvelle occasion. Une partie ne contribue qu'une fois à la conversion de partie. Les seuils exacts restent à calibrer.

**Récupération** — supprimer la définition « précision du coup suivant ». Définir un événement d'erreur coûteuse, mesurer l'évolution de la position sur les trois décisions suivantes du joueur (fenêtre à confirmer par validation), puis classer : avantage récupéré, position stabilisée/défendable, ou avantage non récupéré. Ne pas confondre récupération positionnelle et résultat final. Plusieurs erreurs rapprochées dans une même séquence forment un seul épisode.

**Constance** — retirer le score actuel. La dispersion des pertes n'est pas une compétence. Une future « variabilité de performance » pourra être descriptive, sans être utilisée pour déclarer une force/faiblesse.

### Tactique

Pour chaque motif, séparer :
- positions où le motif existe ;
- occasions réellement jouables et validées ;
- motif trouvé par le joueur ;
- occasion manquée qui coûte réellement ;
- couverture du détecteur sur les positions où il pouvait s'appliquer.

Le taux d'occasions manquées est `missed / (found + missed)` uniquement si les deux catégories sont validées et si la couverture est mesurée pour ce motif. Le nombre de parties observées doit être spécifique au détecteur, pas hérité d'une couverture générale de la partie. Les motifs géométriques ne sont pas assimilés à des tactiques gagnantes sans vérification de la ligne et du coût positionnel.

### Estimation de niveau

Supprimer l'estimation Elo par domaine basée sur `(score - moyenne) * 8`. Elle n'a pas de calibration empirique. Une estimation de niveau ne sera réintroduite qu'après entraînement et validation hors échantillon sur des parties/joueurs de classement connu, avec intervalle d'incertitude et contrôle par cadence, moteur et profondeur.

## Plan d'implémentation

1. Introduire les types V2 et les fonctions pures sans remplacer immédiatement les écrans existants.
2. Écrire des tests synthétiques sur les cas limites : données manquantes, alternance des couleurs, doublons, analyses hétérogènes, plusieurs occasions dans une partie, avantage qui fluctue autour du seuil.
3. Constituer un corpus de positions annotées pour les phases et les détecteurs tactiques.
4. Implémenter les métriques par partie, puis l'agrégation inter-parties avec incertitude.
5. Comparer V1/V2 sur les mêmes parties et documenter les écarts avant migration de l'interface.
6. Retirer les anciens indicateurs seulement lorsque leurs remplaçants sont testés et que les usages UI ont été migrés.

## Hors périmètre de cette première étape

- Ne pas afficher de nouvel Elo estimé.
- Ne pas changer les écrans statistiques avant validation du contrat.
- Ne pas modifier les seuils de tactique sans corpus de validation.
- Ne pas supprimer les données historiques ni recalculer silencieusement les anciennes parties.

## Première implémentation livrée sur `refactor/metrics-v2`

Le module `src/analysis/metricsV2.ts` fournit désormais une première mesure descriptive de la qualité des décisions :

- agrégation en deux temps : décisions par partie, puis moyennes/médianes entre parties ;
- perte de chances de gain en points de pourcentage, calculée du point de vue du joueur ;
- couverture d'évaluation explicite et décisions sans évaluation exclues des taux ;
- gaffes, erreurs et imprécisions dédupliquées par demi-coup, en ne conservant que la catégorie la plus sévère ;
- fréquences par 100 décisions évaluées ;
- déduplication des parties par identifiant.

Le résultat est exposé dans `computeMetrics().decisionQuality` et présenté dans le bilan joueur. Les tests couvrent notamment les couleurs, la pondération égale des parties, les données manquantes, les doublons et les catégories d'erreur.

**Limite actuelle :** ce sont des statistiques descriptives, pas des estimations de niveau ni des intervalles de confiance calibrés. Le jeu de tests est écrit et raccordé à `npm test`, mais il reste à l'exécuter dans un environnement de build avant toute fusion.
