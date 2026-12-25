# Refonte méthodologique du style de jeu

## Objectif

Décrire des tendances observables dans les décisions du joueur, sans confondre intention stratégique, qualité d'exécution, contexte de partie et événements isolés. En cas de données insuffisantes, le système doit s'abstenir.

## Audit du modèle actuel

1. **Agressivité** : fréquence des échecs, prises et cases de la zone du roi attaquées sont des proxys d'activité. Ils ne prouvent ni une intention d'attaque ni une attaque durable. Une séquence forcée ou un roi adverse exposé peut gonfler ces mesures.
2. **Tactique** : la moyenne des variations absolues de l'évaluation mesure la volatilité, pas la vision tactique. Elle augmente aussi avec les gaffes du joueur, les erreurs adverses et les positions instables.
3. **Positionnel** : les coups silencieux et la durée de partie ne mesurent pas la qualité positionnelle. Une longue partie peut simplement être égale ou mal convertie.
4. **Défensif** : revenir de -150 à -30 cp ne prouve pas une bonne défense ; l'adversaire peut avoir rendu l'avantage. Il faut évaluer les décisions du joueur pendant la phase de pression.
5. **Solide** : peu de gaffes et faible volatilité mesurent plutôt la propreté / stabilité. Les erreurs doivent être normalisées par les décisions réellement analysées.
6. **Scores ancrés** : ancres linéaires et pondérations codées en dur ne sont pas validées empiriquement. Un score 0–100 peut donner une fausse impression de précision.
7. **Échantillon** : cinq parties constituent un seuil d'affichage, pas une garantie statistique. Les parties d'une même session ou ouverture ne sont pas indépendantes ; les profils par couleur ont encore moins de données.
8. **Biais de contexte** : Elo, cadence, couleur, ouverture, adversaire, résultat et complétude Stockfish peuvent modifier les indicateurs.

## Principes de la nouvelle version

- Ne jamais utiliser un proxy unique comme preuve d'un style.
- Calculer les mesures au niveau de la décision, puis agréger par partie pour éviter qu'une longue partie domine.
- Séparer explicitement **tendance de jeu** et **qualité d'exécution**.
- Distinguer occasions créées, occasions manquées et occasions converties.
- N'utiliser les évaluations moteur que si elles sont disponibles, cohérentes, de profondeur comparable et correctement orientées du point de vue du joueur.
- Ne pas attribuer au joueur le changement d'évaluation causé par le coup adverse.
- Présenter indicateurs bruts, couverture, taille d'échantillon et confiance ; masquer les classements incertains.
- Comparer des parties comparables (cadence, niveau adverse, couleur) ou exposer les limites.
- Calibrer les seuils sur des jeux de référence et vérifier la stabilité en retirant quelques parties.
- Conserver « indéterminé / profil mixte » plutôt que forcer un style dominant.

## Dimensions à redéfinir

| Dimension | Mesures candidates | Ce qui ne suffit pas |
|---|---|---|
| Agressivité / initiative | pression durable créée, pièces mobilisées vers le roi, menaces concrètes, sacrifices correctement évalués, maintien de l'initiative | échecs, prises, attaques de cases seules |
| Tactique | occasions tactiques disponibles, occasions créées, précision de détection et conversion, erreurs tactiques évitées | volatilité brute, nombre de prises |
| Positionnel | amélioration des pièces, contrôle de cases et structures, décisions sans tactique immédiate évaluées avec contexte | longueur de partie, coups silencieux seuls |
| Défense / résilience | qualité des meilleurs choix disponibles dans les positions défavorables, réduction de l'avantage adverse, ressources défensives trouvées | retour au score seul |
| Solidité / fiabilité | fréquence et gravité des erreurs par décision analysée, stabilité dans des positions comparables, occasions adverses concédées | absence de gaffe sur un petit échantillon |

Ces dimensions sont des hypothèses de travail, pas des définitions déjà validées. Il faudra vérifier ce que les données importées permettent réellement de mesurer.

## Plan de travail

1. Cartographier précisément les données disponibles dans AnalyzedGame et leur provenance / couverture.
2. Écrire des tests adversariaux démontrant les faux positifs du modèle actuel.
3. Définir les métriques calculables de façon fiable ; marquer les autres comme non mesurables plutôt que les approximer.
4. Implémenter le nouveau calcul derrière une API stable, avec tests unitaires et fixtures de parties légales.
5. Revoir les libellés UI pour distinguer style, exécution et confiance.
6. Valider sur des lots de parties réelles anonymisées et comparer la stabilité des résultats avant activation.

## Critère d'acceptation

Un profil ne doit pas changer radicalement à cause d'une seule partie atypique, ne doit pas qualifier une gaffe de « tactique » ou une erreur adverse de « bonne défense », et doit expliquer chaque conclusion par des mesures observables et leur couverture.
