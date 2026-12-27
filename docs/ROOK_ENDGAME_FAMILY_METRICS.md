# Fiabilité statistique par famille — finales de tours

Le calculateur `calculateRookEndgameFamilyMetrics` produit une matrice de confusion indépendante pour chaque famille de motif (par exemple Lucena, Philidor, pion passé / tour derrière le pion).

## Règles d'éligibilité

- Seules les références positives ou négatives adjudiquées indépendamment peuvent entrer dans TP, FP, FN ou TN.
- Une référence ambiguë est comptée dans `excludedAmbiguous`, jamais transformée en négatif.
- Une référence en attente est comptée dans `pendingOrUnadjudicated`.
- Une référence adjudiquée sans prédiction est comptée dans `excludedNoPrediction`.
- La couverture est le nombre de prédictions évaluables divisé par le nombre de références positives/négatives adjudiquées.

## Indicateurs

Par famille : précision, rappel, spécificité, exactitude, F1 et couverture. Une métrique sans dénominateur défini vaut `null`, pas zéro.

## Limite importante

Les tests actuels utilisent des données synthétiques pour vérifier les calculs. Ils ne constituent pas une évaluation réelle des détecteurs Lucena/Philidor et ne doivent pas être présentés comme une performance mesurée. Il faut d'abord adjudier indépendamment un corpus assez large et représentatif.
