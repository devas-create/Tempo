# Audit de fiabilité du profil joueur

**Périmètre :** code de `src/analysis/metrics.ts`, `src/analysis/playerProfile.ts`, `src/pages/Bilan.tsx` et `src/analysis/trainingTransfer.ts`, état du 19 décembre 2026.

Cet audit décrit ce que les calculs mesurent réellement. Il ne modifie ni les seuils, ni les scores, ni l'interface. Son objectif est d'éviter qu'une mesure partielle soit interprétée comme une compétence échiquéenne complète.

## Synthèse

| Domaine | Donnée réellement utilisée | Limite principale |
| --- | --- | --- |
| Ouverture | Précision Stockfish sur les coups du joueur classés en ouverture | Ne mesure pas la connaissance théorique ni la qualité du plan |
| Milieu de jeu | Précision Stockfish sur les coups classés en milieu de jeu | Ne mesure pas directement la compréhension stratégique |
| Finale | Précision Stockfish sur les coups classés en finale | Ne mesure pas la connaissance des finales ni la technique de conversion à elle seule |
| Sécurité des pièces | Nombre de gaffes classifiées rapporté aux coups joués | Dépend de la classification des erreurs ; ce n'est pas un détecteur exhaustif de pièces en prise |
| Conversion | Part des coups conservant presque toute l'évaluation dans les positions où le joueur est largement gagnant | Ne mesure que les positions détectées comme gagnantes par le modèle de chances de gain |
| Récupération | Précision du coup suivant après une perte d'au moins 10 points de chances de gain | Mesure le coup suivant, pas le retour effectif à une position égale ou gagnante |
| Tactique | Aucune mesure de compétence calculée dans ce score de domaine | Le score technique de repli n'est pas une observation et l'échantillon est nul ; le domaine doit rester absent des classements |
| Stabilité des pertes | Variabilité des pertes d'évaluation d'un coup à l'autre | Ne mesure ni la concentration ni la force ; exclue à juste titre du profil longitudinal |

## Détail des mesures

### Ouverture, milieu de jeu et finale

Le score est la moyenne de la précision dérivée de la perte de chances de gain sur les coups du joueur. La phase est estimée depuis le matériel présent dans le FEN. Pour les anciennes analyses sans FEN, le code utilise un repli fondé sur le numéro du demi-coup.

- **Mesuré :** précision Stockfish des coups observés dans la phase attribuée.
- **Estimé :** attribution du coup à une phase échiquéenne, en particulier avec le repli historique sans FEN.
- **Non mesuré :** connaissance de l'ouverture, qualité d'un plan stratégique, compréhension des structures de pions ou maîtrise théorique des finales.

Le nombre de positions affiché correspond aux coups effectivement classés dans la phase, pas au nombre de parties ni au nombre de concepts maîtrisés.

### Sécurité des pièces

Le score actuel pénalise le nombre de gaffes classifiées rapporté au nombre de coups du joueur. Il dépend donc de la détection et de la catégorisation des erreurs en amont.

Il ne prouve pas qu'une pièce attaquée est effectivement gagnable et ne constitue pas un inventaire exhaustif de toutes les pièces laissées sans défense. Les motifs géométriques de pièces en prise restent exclus des diagnostics tant qu'ils ne sont pas validés par une variante légale et pertinente.

### Conversion

Le calcul repère les positions où le modèle estime les chances de gain du joueur à au moins 80 %, puis compte la proportion de coups dont la perte de chances de gain reste inférieure à 5 points.

- **Mesuré :** conservation de l'avantage selon cette définition opérationnelle.
- **Dépendance :** évaluation Stockfish et fonction de conversion centipions-vers-chances de gain.
- **Non mesuré :** capacité générale à convertir tout type d'avantage, notamment les avantages positionnels non traduits par le seuil choisi.

Sans position gagnante observée, le score de repli technique ne doit pas être pris pour une mesure : l'échantillon reste nul et le domaine n'est pas retenu comme observé.

### Récupération

Le calcul observe le coup du joueur qui suit immédiatement son propre coup ayant perdu au moins 10 points de chances de gain. Il mesure la précision de ce coup de reprise.

Cela ne démontre pas que le joueur a récupéré la partie, annulé le désavantage ou retrouvé une position égale. Le libellé et les recommandations doivent rester proportionnés à cette portée.

### Tactique

Le score de domaine tactique n'est pas calculé à partir d'une mesure agrégée dans `computeDomains` : sa valeur interne de repli est 50 avec un échantillon de zéro. Les écrans qui filtrent correctement les domaines par taille d'échantillon ne doivent pas l'afficher comme une compétence mesurée.

En parallèle, `skillDiagnostics` fournit déjà des diagnostics par motif (fourchette, double échec, clouage, mat, promotion, attaque à la découverte, enfilade et sacrifice). Les motifs joués et les occasions manquées sont comptés séparément. Une occasion manquée exige une perte d'au moins 10 points de chances de gain ; pour les motifs concernés, la variante principale de Stockfish doit être présente, commencer par le meilleur coup et être entièrement légale. Une faiblesse n'est dite récurrente qu'avec au moins trois occasions manquées dans trois parties et un taux d'au moins 25 % parmi les occasions détectées.

Ces diagnostics ne couvrent que les occasions reconnues par les détecteurs et ne constituent pas une mesure exhaustive de toute la vision tactique. Ils ne doivent pas être convertis automatiquement en note globale. Le signal géométrique « pièce en prise » reste exclu tant qu'il ne prouve pas qu'une pièce peut réellement être gagnée.

### Stabilité des pertes

Le calcul décrit la dispersion des pertes d'évaluation. Il ne permet pas de conclure à la régularité de la concentration, à la stabilité émotionnelle ou à la force du joueur. Son exclusion du profil longitudinal est donc intentionnelle.

## Profil longitudinal

Le profil compare au plus dix parties analysées récentes aux dix précédentes. Une tendance n'est qualifiée que si chaque période contient au moins cinq parties et vingt positions pour le domaine concerné. Les parties sans coups analysés ou sans date exploitable sont exclues. Depuis la révision du profil, les statuts reposent uniquement sur l'évolution du même indicateur entre les deux périodes (seuil descriptif de 5 points) : un score bas n'est plus qualifié automatiquement de faiblesse et un score haut de point fort, car les domaines ne sont pas étalonnés sur une échelle commune.

Conséquences :
- un score récent peut être visible sans qu'une tendance soit disponible ;
- « données insuffisantes » signifie absence de preuve longitudinale suffisante, pas compétence faible ;
- les domaines sans mesure dédiée, comme la tactique générale, ne doivent pas recevoir de statut de progression ;
- les fenêtres de parties ne prouvent pas à elles seules que le changement vient de l'entraînement.

## Classement et niveaux Tempo : réserve importante

Les scores des domaines sont tous présentés sur 100, mais leurs définitions ne sont pas identiques : précision par phase, fréquence de gaffes, conservation d'un avantage et précision après une erreur ne mesurent pas exactement le même construit.

Depuis la PR #105, le bilan n'affiche plus de conversion en « Elo Tempo » ni de classement transversal fondé sur ces scores. Il présente les scores descriptifs par domaine et utilise le profil longitudinal pour orienter le plan. La fonction historique `estimateSkillRatings` subsiste dans le module de métriques, mais elle ne doit pas être réintroduite dans l'interface comme mesure étalonnée.

Pour arbitrer plus finement le temps d'entraînement entre domaines, il faudra :
1. définir des références propres à chaque domaine plutôt que supposer les scores comparables ;
2. vérifier les seuils sur des corpus diversifiés et des niveaux de jeu variés ;
3. afficher séparément la quantité et la qualité des preuves ;
4. conserver « inconnu » lorsqu'un domaine n'a pas de mesure fiable.

Aucun seuil ou score ne doit être modifié sans tests et justification empirique.

## Transfert de l'entraînement

La comparaison avant/après utilise jusqu'à dix parties analysées de chaque côté du bloc d'exercices associé à un domaine. Elle exige au moins trois exercices, cinq parties de chaque côté et vingt positions mesurées dans chaque période.

C'est un signal descriptif, pas une preuve de causalité : d'autres facteurs peuvent expliquer une évolution. Les tentatives anciennes sans domaine sont ignorées plutôt que réattribuées. Les diagnostics tactiques par motif existent, mais ils ne sont pas encore reliés à une mesure agrégée de transfert vers les parties : ce chantier reste ouvert.

## Suites recommandées

1. Conserver les protections actuelles sur les échantillons et les données manquantes.
2. Ne pas présenter les scores de domaine comme des compétences complètes : garder leurs définitions accessibles et explicites.
3. Étudier en priorité la comparabilité des scores avant d'affiner le classement inter-domaines ou le dosage du plan.
4. Développer des mesures dédiées pour les domaines encore non mesurés, plutôt que leur attribuer des valeurs de substitution.
5. Évaluer les changements sur des tests synthétiques et des données variées ; aucune validation manuelle de l'utilisateur ne doit être requise.

## Vérification complémentaire du niveau estimé (24 décembre 2026)

Le calcul de performance à partir des parties notées utilise une correction linéaire :
`Elo moyen adverse + 400 × (2 × taux de score − 1)`. Cette formule est une approximation bornée, pas la formule logistique Elo exacte de performance. Elle est cohérente avec les tests actuels (8 points sur 15 contre des adversaires à 1500 donnent 1527), mais son libellé ne doit pas laisser croire à une conversion Elo standard. Le calcul n'a pas été modifié : seule sa description est précisée afin de ne pas changer arbitrairement l'estimation affichée.

Les signaux issus des parties, des bots et des problèmes cotés restent des indicateurs de performance hétérogènes. Leur moyenne pondérée est une estimation interne Tempo, pas un classement officiel ni une mesure étalonnée universellement.
