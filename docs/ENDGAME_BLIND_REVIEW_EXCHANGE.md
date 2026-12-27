# Échange aveugle des revues de finales

## Format du dossier à examiner

`createBlindReviewPacket` produit un fichier `tempo-blind-endgame-review` version 1. Il contient uniquement l'identifiant de position, le FEN, le thème à vérifier, le camp au trait, le demi-coup et éventuellement le coup joué.

Le paquet exclut volontairement les prédictions Tempo, les étiquettes et justifications déjà saisies, les coups recommandés par le moteur, les évaluations, la date, l'adversaire et l'identifiant privé de la partie. Le réviseur ne reçoit donc pas le diagnostic à confirmer.

## Réponse indépendante

Le réviseur renvoie un fichier `tempo-blind-endgame-response` version 1, avec l'identifiant exact du paquet, un identifiant de réviseur et une décision pour chaque position. Chaque décision exige un label `positive`, `negative` ou `uncertain` et une justification d'au moins 20 caractères.

L'import vérifie le paquet d'origine, l'identité déclarée, l'absence de doublons, l'appartenance de chaque position au paquet et l'exhaustivité des décisions. Les votes importés peuvent ensuite être transmis à `resolveFieldReviewConsensus`.

## Limites de confiance

Les identifiants de réviseur ne sont pas authentifiés. Le format permet de séparer les informations communiquées et de détecter les incohérences, mais ne prouve ni l'identité ni l'indépendance réelle des personnes. Il faut organiser l'échange des fichiers séparément et ne pas montrer les annotations antérieures au second réviseur.

Ce module définit et teste les formats d'échange ; il ne constitue pas encore une interface d'import/export dans le laboratoire, ni une preuve de précision échiquéenne. Les positions et les votes restent locaux jusqu'à un export manuel explicite.
