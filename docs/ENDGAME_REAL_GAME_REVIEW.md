# Revue locale des finales issues de parties réelles

## Fonctionnement

La page « Laboratoire des finales réelles » extrait des positions à partir de `AnalyzedGame.allMoves`, donc uniquement des parties Chess.com déjà analysées et conservées sur l'appareil.

La sélection est bornée à 40 positions candidates par thème et à trois positions par partie et par thème. Elle comprend :
- les six classifications matérielles actuelles, avec prédiction positive ou négative ;
- l'opposition directe, échantillonnée dans les positions classées comme finales de pions.

Les positions et annotations restent dans le stockage local Tempo. Une nouvelle extraction conserve les annotations précédentes même si elles ne figurent plus dans le nouvel échantillon limité. Aucun PGN, pseudo ou URL de partie n'est envoyé automatiquement ni ajouté au dépôt.

## Identifiants et confidentialité

L'empreinte de partie est un SHA-256 calculé localement à partir des identifiants de partie. La référence interne vers la partie, l'adversaire et la date restent dans le stockage local et sont retirés de l'export des annotations.

L'export contient uniquement les champs du contrat du corpus terrain, ainsi que la prédiction du détecteur au moment de l'extraction. Il ne contient pas l'URL, le PGN, le pseudo ni la référence locale de la partie.

## Interprétation

Une annotation faite dans l'interface est marquée `reviewed` avec un seul réviseur. Elle n'est pas admissible aux métriques terrain. Le contrat existant exige une seconde revue indépendante et un arbitrage (`adjudicated`) avant de compter une position comme vérité de référence.

Les résultats extraits ne constituent pas une mesure de précision. Ils sont une file de travail pour créer un jeu de positions annotées.

## Limites de cette première version

- Seules les parties déjà analysées et contenant `allMoves` sont éligibles.
- Les échantillons couvrent les classifications matérielles et l'opposition directe, pas encore l'activité du roi, le zugzwang ou la conversion.
- Les échantillons sont désormais équilibrés autant que possible entre prédictions positives et négatives, avec un plafond de trois positions par partie et par thème. La sélection est déterministe, mais ne garantit pas encore un échantillon statistiquement représentatif.
- Le diagnostic de type de finale reste matériel ; il ne décrit pas à lui seul la qualité stratégique de la position. Chaque candidat conserve aussi, lorsqu'ils existent, le coup joué, le meilleur coup moteur, la perte en centipions et la profondeur pour faciliter l'examen.
