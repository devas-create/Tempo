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


## Faits observables attachés aux exemples d'erreur

Chaque exemple de faux positif ou faux négatif affiche désormais des faits calculables directement depuis son FEN : matériel par camp, cases des rois, distance de chaque roi aux quatre cases centrales, nombre de coups légaux du roi au trait (l'autre valeur reste indisponible), et opposition directe sur rangée ou colonne lorsqu'elle existe.

Ces champs sont volontairement descriptifs. Une distance au centre ou un nombre de coups légaux ne suffit pas à juger l'activité réelle d'un roi ; le détecteur d'opposition ne couvre pas les oppositions distantes ou diagonales. Ces indices facilitent l'inspection et la formulation d'hypothèses, mais ne sont pas présentés comme une explication causale de l'erreur.


## Signatures descriptives des erreurs

Le laboratoire ventile aussi séparément les faux positifs et faux négatifs validés selon trois caractéristiques calculées depuis le FEN : le roi le plus proche des quatre cases centrales (ou égalité), la mobilité légale du roi au trait regroupée en bandes 0–2, 3–5 et 6+, et la présence d'une opposition directe détectée.

Chaque dimension est agrégée indépendamment ; elles ne sont pas combinées en profils croisés, afin de limiter la fragmentation de petits corpus. Jusqu'à deux positions illustratives sont conservées par groupe. Les bandes de mobilité concernent uniquement le roi du camp au trait, car le calcul des coups légaux de l'autre roi n'est pas disponible dans cette position.

Ces associations ne sont pas des explications causales. Elles ne démontrent ni que la caractéristique a provoqué l'erreur, ni que sa présence est stratégiquement bonne ou mauvaise. Les exemples doivent être inspectés et annotés avant toute modification du détecteur. Les tests de ce module reposent sur des positions synthétiques et ne mesurent pas la performance réelle.


## Profil des couleurs de cases dans les finales de fous

Pour les positions classées matériellement comme finales de fous, Tempo décrit le nombre de fous blancs et noirs sur cases claires et sombres, identifie une paire de fous lorsqu'un camp possède au moins un fou sur chaque couleur, et distingue le cas strict d'un seul fou par camp sur couleurs identiques ou opposées.

La relation « un fou chacun » n'est renseignée que lorsque chaque camp possède exactement un fou. Les positions avec plusieurs fous ne sont pas forcées dans cette catégorie ; la paire de fous est décrite séparément pour chaque camp.

Cette détection ne conclut rien sur la valeur stratégique des fous, la présence d'une forteresse ou le caractère nul de la finale. Le thème « fous de couleurs opposées » reste partiel : seule la configuration matérielle exacte est identifiée. Les tests utilisent des FEN synthétiques et vérifient les cas positifs, négatifs, paires de fous, positions hors thème et FEN invalides.
