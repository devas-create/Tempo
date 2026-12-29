# Tempo — vision produit et feuille de route

## 1. Vision

Tempo est un professeur d'échecs personnel, local et progressif. Il ne se contente pas de compter les erreurs : il construit une compréhension prudente du joueur, propose un travail adapté, puis vérifie si ce travail améliore réellement son jeu.

**Promesse :** comprendre le joueur, choisir le bon travail au bon moment, et rendre les progrès visibles et fiables.

Tempo doit rester utile sans compte ni serveur obligatoire. Les analyses, l'historique et les annotations restent sur l'appareil ; les imports Chess.com, les puzzles Lichess et la tablebase optionnelle utilisent des services publics réseau. Aucun LLM n'est requis à ce stade : Stockfish, les règles des échecs, des heuristiques explicables et des statistiques suffisent. Un LLM ne sera envisagé que si un besoin pédagogique précis ne peut pas être couvert autrement et si son coût, sa confidentialité et sa fiabilité sont justifiés.

## 2. Le cycle pédagogique central

1. **Observer** — parties importées, coups, évaluations Stockfish, exercices, résultats et historique.
2. **Comprendre** — profil multidimensionnel : forces, difficultés, habitudes, évolution et qualité des preuves.
3. **Décider** — priorités de travail, dosage, consolidation des acquis et prévention des régressions.
4. **Entraîner** — exercices issus des propres parties, puzzles ciblés, explications et répétition espacée.
5. **Mesurer** — autonomie, régularité des résultats, transfert vers les parties et évolution dans le temps.
6. **Adapter** — réviser le profil et le programme à partir des nouvelles observations.

Chaque étape doit être traçable : une recommandation doit pouvoir expliquer quelles observations la motivent et avec quel niveau de confiance.

## 3. Principes non négociables

- **Fiabilité avant sophistication :** pas de diagnostic présenté comme certain sans preuves suffisantes.
- **Mesuré / estimé / inconnu :** distinguer les statistiques observées, les heuristiques et les données insuffisantes.
- **Échantillons et confiance :** tenir compte du nombre de parties, des occasions et de leur diversité.
- **Profil complet :** ne pas réduire le joueur à trois faiblesses ; suivre aussi les forces et les acquis.
- **Équilibre pédagogique :** corriger les difficultés persistantes, consolider les progrès, entretenir les forces et prévenir les régressions.
- **Explicabilité :** chaque priorité et chaque évolution doit être compréhensible.
- **Pas de faux tactiques :** une attaque géométrique n'est pas une preuve de gain ; valider les lignes avec Stockfish et les règles légales.
- **Local-first :** IndexedDB comme stockage principal, export/import JSON, aucune synchronisation distante obligatoire.
- **Respect de l'interface :** préserver la composition existante, notamment le radar, les couleurs, la hiérarchie et les proportions. Aucun redesign sans demande explicite.
- **Accessibilité pratique :** mobile, petits écrans et modes clair/sombre, dont Samsung.
- **Autonomie de l'utilisateur :** les évolutions doivent être livrées en petites PR lisibles, sans exiger de tests techniques manuels.

## 4. Architecture fonctionnelle cible

### A. Données et qualité
- Import PGN et parties Chess.com / Lichess.
- Analyse Stockfish versionnée et provenance des données.
- Détection des parties incomplètes ou sans coups analysés.
- Stockage local robuste, migrations, export et restauration.
- Déduplication et cohérence des historiques.

### B. Analyse du jeu
- Erreurs et occasions tactiques validées par des lignes légales.
- Matériel, calcul, défense, stratégie, finales et ouvertures.
- Mesures clairement définies et documentées.
- Profondeur et limites de l'analyse explicites.

### C. Profil joueur
- Forces et faiblesses par domaine et sous-compétence.
- Tendances temporelles et stabilité.
- Niveau de confiance, volume et diversité des observations.
- Historique des changements, y compris les compétences acquises et celles à entretenir.

### D. Coach et plan adaptatif
- Priorités fondées sur les preuves, la persistance et le coût des erreurs.
- Consolidation des compétences en progrès.
- Renforcement des difficultés stables ou récurrentes.
- Alerte sur les régressions.
- Répartition du temps entre correction, consolidation et entretien.
- Explication du « pourquoi maintenant ? » pour chaque priorité.

### E. Entraînement
- Exercices issus des erreurs personnelles et puzzles complémentaires.
- Résultats indépendants, avec aide ou solution affichée.
- Progression récente et historique, sans surinterpréter de petits échantillons.
- Répétition et vérification du transfert dans les parties suivantes.

### F. Restitution
- Bilan lisible et honnête, sans surcharge.
- Radar et présentation actuels préservés.
- Explications pédagogiques accessibles des indicateurs.
- Évolution dans le temps et prochaines actions concrètes.

## 5. Feuille de route réorganisée

### Phase 0 — Fiabiliser les fondations
- Contrôler les imports, parties analysées, identifiants et migrations.
- Exclure les données inutilisables des calculs concernés.
- Ajouter des tests de non-régression sur les cas incomplets.
- Vérifier export, import et restauration.

**Sortie attendue :** les données utilisées par Tempo sont cohérentes et leur qualité est connue.

### Phase 1 — Construire un profil digne de confiance
- Vérifier les définitions de chaque indicateur.
- Distinguer manque de données, signal isolé et faiblesse récurrente.
- Élargir progressivement le profil au-delà des seuls motifs tactiques.
- Suivre les forces et les compétences à entretenir.
- Mesurer les évolutions sur des fenêtres comparables.

**Sortie attendue :** le profil décrit ce que l'on sait, ce que l'on soupçonne et ce que l'on ne sait pas.

### Phase 2 — Faire du profil un vrai programme d'entraînement
- Relier chaque priorité à des exercices pertinents.
- Pondérer les signaux des parties et les résultats d'exercices.
- Consolider les progrès, corriger les difficultés persistantes et détecter les régressions.
- Définir un équilibre entre correction, consolidation et entretien.
- Expliquer chaque recommandation.

**Sortie attendue :** une séance cohérente avec l'ensemble du profil, pas uniquement un classement d'erreurs.

### Phase 3 — Vérifier le transfert
- Comparer les résultats d'exercices aux parties ultérieures.
- Vérifier si une compétence travaillée se manifeste réellement en partie.
- Éviter de déclarer une faiblesse résolue sur la seule réussite de puzzles.
- Adapter la fréquence de révision.

**Sortie attendue :** Tempo sait si l'entraînement améliore le jeu réel.

### Phase 4 — Compléter la couverture échiquéenne
- Développer progressivement stratégie, défense, finales, ouvertures et calcul.
- N'ajouter un indicateur que s'il est défini, mesurable et testable.
- Garder les limites visibles lorsqu'une analyse est incomplète.

**Sortie attendue :** une vision plus globale du joueur, sans indicateurs artificiels.

### Phase 5 — Consolider l'expérience
- Compatibilité mobile et Samsung.
- Préserver les choix visuels validés.
- Améliorer les explications, la navigation et la lisibilité.
- Vérifier les sauvegardes, migrations et scénarios de reprise.

**Sortie attendue :** une application fiable et agréable au quotidien.

### Phase 6 — Décider des évolutions avancées
- Évaluer les besoins réels avant toute synchronisation cloud.
- Évaluer l'intérêt d'un LLM seulement sur un cas pédagogique non couvert.
- Mesurer coût, confidentialité, latence, qualité et possibilité de repli.
- Ne pas ajouter de complexité sans bénéfice démontré.

## 6. Ordre de priorité opérationnel

L'ordre de travail est désormais :

1. Qualité des données et fiabilité des métriques.
2. Profil complet, confiance et évolution.
3. Programme adaptatif équilibré.
4. Mesure du transfert vers les parties.
5. Couverture des autres domaines échiquéens.
6. Finition UX et fonctions avancées.

Les corrections de fiabilité peuvent traverser plusieurs phases et restent prioritaires lorsqu'elles affectent les conclusions pédagogiques.

## 7. Critères de réussite

Tempo progresse dans la bonne direction si :
- une recommandation peut être reliée à des observations précises ;
- les données insuffisantes ne produisent pas de faux diagnostic ;
- les forces sont entretenues autant que les faiblesses sont corrigées ;
- les progrès en exercice sont distingués du transfert en partie ;
- une régression est détectée sans effacer les acquis historiques ;
- le plan évolue avec le joueur et explique ses choix ;
- les données restent exportables et utilisables localement ;
- l'interface validée reste intacte.

Les sections 8 et 9 sont des archives. L'état courant et les priorités actualisées sont dans la section 10.

## 8. Archives — état de travail au 19 décembre 2026

- PR #94 à #104 : fondations du profil, plan adaptatif, diagnostics et mesure du transfert — fusionnées.
- PR #105 : retrait des pseudo-Elo transversaux au profit des scores descriptifs et du profil longitudinal — fusionnée, CI réussi.
- PR #106 : clarification du guide statistique pour comparer chaque domaine à sa propre évolution, et non aux autres domaines — ouverte, CI réussi au dernier contrôle.
- Les diagnostics tactiques par motif sont déjà présents, mais ne constituent pas encore un score tactique global ni une mesure de transfert agrégée.
- Aucun diagnostic stratégique dédié n'est actuellement suffisamment défini pour être présenté comme une mesure.
- La suite immédiate est d'étendre prudemment les diagnostics tactiques, puis d'étudier des indicateurs stratégiques validables sans détourner les mesures de précision Stockfish.

## 9. Archives — état de travail au 24 décembre 2026

- Le coach d'analyse commente chaque coup sans LLM (~60 types de messages, filtrés par niveau visé), jusqu'à 10 messages par coup.
- L'analyse d'une partie transforme une erreur en exercice jouable immédiatement (« Transformer en exercice »).
- Les problèmes Lichess sont choisis d'après les faiblesses détectées, avec flèche du coup précédent et exploration libre après la fin.
- Le suivi « tu as travaillé ce motif, en rates-tu moins depuis ? » compare, motif par motif, les occasions manquées avant et après le début de l'entraînement (seuils : 5 tentatives, 5 occasions de chaque côté, écart de 10 points).
- Le bilan ouvre sur une priorité unique avec un exemple concret tiré des parties et un bouton « Travailler ça ».
- Les moments clés (gaffes et erreurs du joueur, au plus 6 par partie) sont ré-analysés à profondeur 18 après la passe complète à profondeur 12 : meilleur coup, variante et mat forcé mieux qualifiés sans ralentir tout l'import. En cas d'échec du moteur, la partie garde la profondeur 12.
- Le Bilan affiche une estimation du niveau réel, distincte de l'Elo affiché : moyenne pondérée de deux signaux sur une échelle comparable (performance dans les parties notées de la cadence affichée — rapide, blitz ou bullet, score contre les bots de niveau connu), chaque signal pesé par son volume de données. Les problèmes cotés Lichess en sont volontairement exclus : leur échelle diffère de celle de Chess.com, les mélanger fausserait l'estimation — la note tactique reste affichée à part, à son échelle. La marge d'incertitude rétrécit quand les données s'accumulent ; en dessous de trois observations par signal, il ne compte pas.
- À l'ouverture du site, les nouvelles parties Chess.com de toutes les cadences (rapide, blitz, bullet) sont détectées et analysées automatiquement (au plus 3 par passe, une vérification toutes les 6 heures), avec un bandeau discret quand au moins une partie a été ajoutée. Échec réseau ou moteur : la passe reste silencieuse et ne gêne jamais l'utilisation.
- Le Bilan déduit un style de jeu des parties analysées (agressif, tacticien, positionnel, défensif, solide) à partir de décisions mesurées coup par coup : pression sur la zone du roi adverse lue sur les positions réelles, échecs et prises, volatilité imputable aux coups du joueur, manœuvres silencieuses, parties longues, précision quand le joueur est dominé, positions sauvées, légèreté des erreurs. La carte affiche aussi les mesures brutes (pression, échecs, prises, volatilité) pour que le profil reste vérifiable. Blancs et Noirs sont évalués séparément et la carte signale un style différent par couleur. Cinq parties minimum ; profil équilibré annoncé quand aucun style ne domine ; pas de style défensif sans situation de défense vécue. Un style n'est ni une qualité ni un défaut.
- Les bots s'adaptent au joueur : le niveau conseillé vient de l'estimation du niveau réel (ajustée des derniers résultats contre les bots), et le mode adaptatif recalcule à chaque partie le défaut à faire travailler, en alternant les trois points faibles les plus sévères au lieu de marteler toujours le même.
- Reste à faire, dans l'ordre :
  1. Fiabiliser la détection tactique : déviation et attraction sont détectées de façon conservative ; les valider sur un corpus de parties annotées avant d'en faire des faiblesses récurrentes.
  2. Bots : adapter aussi la difficulté en cours de partie (alléger la pression si le joueur est dépassé, la renforcer s'il s'en sort).
  3. Ouvertures : situer les sorties de théorie (plus tard, par conception).

## 10. État de travail au 28 décembre 2026

- Les diagnostics tactiques recensent 14 thèmes et le lab de fiabilité en couvre 10. Les détecteurs restent conservateurs ; leur présence ne vaut pas validation de précision sur les parties réelles.
- Les statistiques comparent les décisions aux adversaires, documentent les intervalles d'incertitude par partie et distinguent les mesures observées des estimations.
- Le catalogue ECO est embarqué pour fonctionner hors ligne, et le répertoire personnel d'ouvertures est pris en compte.
- Les pilotes `/fiabilite-tactique` et `/fiabilite-finales` existent. Le corpus de finales est encore vide et aucune mesure terrain représentative n'est disponible sans annotations indépendantes ; un réviseur unique ne permet pas de conclure un consensus.
- Le déploiement GitHub Pages est configuré et les PR comme les push sur `main` passent par la CI. La maintenance des dépendances reste un chantier séparé.
- Prochaines priorités : constituer un corpus annoté de parties réelles avec revue indépendante ou arbitrage, actualiser la documentation d'utilisation, puis traiter séparément la maintenance des dépendances et la lisibilité du code.

## 11. État de travail au 29 décembre 2026

- La répétition espacée est passée à FSRS (ts-fsrs, MIT) après une comparaison en ombre sur les historiques réels d'entraînement (`FSRS-COMPARISON.md`) ; l'ancien scheduler à intervalles fixes reste disponible en CI pour la comparaison. Aucune migration de données : les cartes sont reconstruites en rejouant l'historique append-only des essais.
- Les statistiques sont passées à la qualité de décision (métriques V2, `metrics-v2-spec.md`) : intervalles d'incertitude par clusters de parties, segments reliés aux parties sources, points tournants détectés.
- Les motifs tactiques ne sont comptés que si la variante du moteur montre qu'ils aboutissent, avec régression de causalité et échantillons de fiabilité reproductibles.
- Les explications de coups n'affirment que ce qui est prouvé sur la position (fichier ouvert, avant-poste, paire de fous, pion passé, structure de pions) : la phase P3 « explications liées aux preuves » est livrée.
- L'analyse en arrière-plan affine les coups suspects après l'import, les routes sont chargées à la demande, ESLint est en CI et la stack est à jour (React 19, Vite 6, TypeScript 5.9).
- Les ouvertures reconnaissent les transpositions par position, le catalogue ECO complet fonctionne hors ligne et le répertoire personnel gère les branches.
- Le Bilan compare les scores aux adversaires, n'annonce un progrès, un recul ou une priorité que s'ils sont nets, et s'ouvre sur une synthèse allégée.
- Les trois labos de fiabilité (`/fiabilite`, `/fiabilite-finales`, `/fiabilite-tactique`) sont documentés dans le README ; leurs annotations restent locales à l'appareil.
- Reste à faire, dans l'ordre :
  1. Constituer un corpus annoté de parties réelles avec revue indépendante ou arbitrage : le labo d'annotation existe, le corpus est encore vide — c'est la condition pour valider la déviation et l'attraction, et les diagnostics de finales, sur des parties réelles plutôt que sur des problèmes Lichess.
  2. Importer les parties Lichess et l'import PGN direct (aujourd'hui seules les parties Chess.com sont importables), pour élargir l'entonnoir sans toucher au socle de mesures.
  3. Bots : adapter la difficulté en cours de partie (alléger la pression si le joueur est dépassé, la renforcer s'il s'en sort) — la sortie de théorie aux ouvertures reste prévue plus tard, par conception.
  4. Actualiser la documentation d'utilisation et ajouter un index des docs (18 documents, sans table des matières).
  5. Découvrabilité produit : la promesse (mesure du transfert, honnêteté des mesures, local et gratuit) n'apparaît nulle part en première page.
