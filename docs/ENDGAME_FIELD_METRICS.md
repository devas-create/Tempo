# Mesures de fiabilité des détecteurs de finales

## Source des références

Les métriques du laboratoire sont calculées exclusivement à partir des candidats locaux qui possèdent un `fieldConsensus` admissible selon `isEligibleForFieldMetrics` : au moins deux réviseurs déclarés distincts, accord positif/négatif ou arbitrage valide. Les avis uniques, incertains, en désaccord non arbitré et en attente sont exclus.

Les identifiants de réviseur ne sont pas authentifiés par l'application. Le processus d'échange et de revue reste une condition externe à la validité statistique.

## Matrice de confusion par thème

Pour chaque thème, la prédiction du détecteur est comparée au label de référence :

- TP : détecteur positif, référence positive.
- FP : détecteur positif, référence négative.
- FN : détecteur négatif, référence positive.
- TN : détecteur négatif, référence négative.

Les métriques affichées sont précision, rappel, spécificité et F1. Une métrique dont le dénominateur est nul est affichée comme indisponible, jamais comme zéro. Les positions sans prédiction du détecteur sont comptées séparément et exclues de la matrice.

## Interprétation et limites

Les résultats sont séparés par thème ; aucun score global ne mélange des familles de positions différentes. Le nombre de références admissibles et les positions exclues sont visibles à côté des scores.

Le corpus est local à l'appareil et peut être petit, déséquilibré ou biaisé par les parties analysées et le processus de sélection. Les chiffres sont descriptifs du corpus validé courant, pas une estimation représentative de la performance sur toutes les parties Chess.com. Il faudra accumuler des positions diverses, auditer les erreurs et contrôler les doublons/parties sources avant toute affirmation générale.

Les tests automatisés utilisent des fixtures synthétiques de matrice de confusion. Ils vérifient les calculs et les règles d'exclusion ; ils ne constituent pas une mesure empirique de la qualité des détecteurs.


## Audit descriptif des erreurs

Le laboratoire présente séparément les faux positifs et les faux négatifs validés, ventilés par thème, profil matériel (pions seuls, tours, fous, cavaliers, dame présente, combinaisons) et camp au trait. Chaque groupe conserve jusqu'à trois exemples locaux avec FEN et, si disponibles, coup joué, meilleur coup moteur et perte estimée. Les identifiants affichés sont ceux des candidats locaux ; les exports de revue continuent d'exclure les URL, pseudonymes et identifiants privés de partie.

Cette ventilation est un outil de triage pour choisir les positions à inspecter. Elle ne permet pas, à elle seule, d'affirmer la cause d'une erreur : les groupes peuvent être petits, corrélés entre eux et biaisés par la sélection des parties ou des positions. Il faut examiner les positions et documenter les mécanismes avant de modifier un détecteur. Les tests de ce module utilisent exclusivement des fixtures synthétiques et ne constituent pas une mesure de performance réelle.
