# Échange aveugle des revues de finales

## Format du dossier à examiner

`createBlindReviewPacket` produit un fichier `tempo-blind-endgame-review` version 1. Il contient uniquement l'identifiant de position, le FEN, le thème à vérifier, le camp au trait, le demi-coup et éventuellement le coup joué.

Le paquet exclut volontairement les prédictions Tempo, les étiquettes et justifications déjà saisies, les coups recommandés par le moteur, les évaluations, la date, l'adversaire et l'identifiant privé de la partie. Le réviseur ne reçoit donc pas le diagnostic à confirmer.

Dans le laboratoire des finales, le bouton d'export construit ce paquet à partir des positions locales et conserve le paquet courant sur l'appareil pour permettre la validation de la réponse correspondante.

## Réponse indépendante

Le réviseur renvoie un fichier `tempo-blind-endgame-response` version 1, avec l'identifiant exact du paquet, un identifiant de réviseur et une décision pour chaque position. Chaque décision exige un label `positive`, `negative` ou `uncertain` et une justification d'au moins 20 caractères.

L'import dans le laboratoire vérifie le paquet local d'origine, l'identité déclarée, l'absence de doublons, l'appartenance de chaque position au paquet et l'exhaustivité des décisions. Les votes sont enregistrés avec chaque position locale et le consensus est recalculé à partir des seuls votes indépendants importés. Les positions ne sont comptées comme références admissibles que si `isEligibleForFieldMetrics` confirme un consensus adjudicated positif ou négatif avec au moins deux réviseurs.

Les anciennes annotations locales à un seul réviseur restent conservées, mais ne sont pas transformées artificiellement en votes indépendants.

## Limites de confiance

Les identifiants de réviseur ne sont pas authentifiés. Le format permet de séparer les informations communiquées et de détecter les incohérences, mais ne prouve ni l'identité ni l'indépendance réelle des personnes. Il faut organiser l'échange des fichiers séparément et ne pas montrer les annotations antérieures au second réviseur.

Le paquet courant est conservé dans le stockage local du navigateur ; pour importer une réponse sur un autre appareil, il faut d'abord y disposer du même paquet d'origine. Les positions et les votes ne sont jamais envoyés automatiquement.
