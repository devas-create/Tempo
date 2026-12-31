# Validation des diagnostics tactiques

## But

Évaluer séparément deux affirmations :

1. **Détection du motif** : la position et la ligne de référence contiennent-elles le thème annoncé ?
2. **Occasion manquée** : le joueur pouvait-il jouer ce thème et son choix a-t-il réellement coûté quelque chose ?

Un motif géométrique présent n'est pas automatiquement une occasion tactique utile, et une erreur moteur n'est pas automatiquement une faiblesse du joueur. Les résultats d'un test de détection ne doivent donc pas être présentés comme une mesure de compréhension générale ou de force échiquéenne.

## État actuel dans Tempo

### Tests synthétiques

`src/analysis/tacticalDetectorEval.ts` et `scripts/test-tactical-detector-eval.mjs` vérifient des positions fabriquées à la main. Ils sont utiles pour les régressions et les cas limites, mais ne mesurent pas la précision terrain.

### Puzzles Lichess en ligne

`src/pages/Reliability.tsx` échantillonne des puzzles par thème. `detectedInPuzzle` dans `src/analysis/detectorEval.ts` rejoue toute la solution du puzzle et cherche le thème sur chaque coup du camp qui résout ; une section de précision mesure aussi les détections sur des puzzles étiquetés avec un autre thème (majorant documenté : Lichess n'étiquette pas tous les motifs présents).

Le clouage reconnaît désormais trois exploitations causales sans moteur : la prise de la pièce clouée (`capturesPinnedPiece`), un mat qui ne tient que parce qu'une pièce clouée ne peut pas répondre (`mateReliesOnPin`, testé en retirant hypothétiquement la pièce clouée), et un échec livré sur une case que la pièce clouée pourrait prendre (`checkUsesPin`). La preuve côté Bilan exige désormais que la prise exploite le clouage : une prise quelconque à côté d'un clouage n'est plus suffisante.

L'attraction ne reconnaît plus que deux formes forcées : l'attraction du roi par échec (le roi peut capturer l'offre et encaisse ensuite un échec) et le sacrifice suivi (pièce posée en prise sans défenseur, capture adverse suivie d'un échec). L'ancienne forme « offre punissable » (une capture adverse laisse le preneur vulnérable) a été supprimée après mesure au labo maison : 1 seul puzzle d'attraction sur 50 la nécessitait, mais elle s'allumait sur 241 des 1 056 positions réelles d'un corpus de parties analysées — de la simple tension de pièces (échanges ordinaires, prises de pions). Après suppression : rappel Lichess 42/50, croisements 42/450, et 20 allumages sur le corpus réel (contre 261). Ses croisements labo incluent des sacrifices réels que Lichess étiquette `sacrifice` (thème hors des dix mesurés) : le taux de précision de ce thème y est donc surestimé en défaveur du détecteur ; le Bilan n'annonce que les combinaisons prouvées (offre → prise → reprise ou mat, gain ≥ 1).

Limites connues sans moteur : les coups silencieux gagnants en finale (poussées de pions, zugzwang) et les pièges par pièce plus chère où la concession est temporelle restent hors de portée des détecteurs géométriques.

Ce test donne un **rappel indicatif conditionnel aux thèmes Lichess et à la sélection de puzzles**. Il ne valide pas :

- les occasions manquées dans une partie réellement jouée ;
- les erreurs de l'évaluation moteur ou le seuil de coût de 10 points WP ;
- la précision, les faux positifs, la spécificité ou la calibration du détecteur ;
- la qualité exhaustive des étiquettes Lichess ;
- une performance représentative de tous les joueurs, niveaux ou types de position.

Le résultat est actuellement temporaire, sans identifiants de puzzles conservés ni manifeste permettant de reproduire exactement le même échantillon. Le script `scripts/eval-detectors.mjs` évalue un autre sous-ensemble de motifs à partir d'un CSV Lichess ; ses détections non assorties à une étiquette sont des **discordances à examiner**, pas des faux positifs confirmés.

### Mesure terrain

Les tests actuels ne constituent pas une mesure terrain annotée des occasions tactiques. Tant qu'un tel corpus n'est pas constitué, les scores de fixtures synthétiques ou de puzzles ne doivent pas être décrits comme la fiabilité générale d'un diagnostic sur les parties d'un joueur.

Le pipeline du premier pilote **fourchette** est maintenant disponible sur `/fiabilite-tactique` :

- `buildTacticalFieldCandidates` extrait les coups recommandés par Stockfish depuis les parties analysées locales, déduplique les positions identiques, limite à trois positions par partie et choisit jusqu'à 60 cas prédits positifs et 60 négatifs.
- Le dossier aveugle contient seulement la FEN, le coup candidat et un identifiant aléatoire propre au dossier. La prédiction, les pseudonymes, URL, identifiants de parties et empreinte de groupe ne sont pas exportés ; la correspondance avec les données locales reste sur l'appareil.
- Deux réviseurs peuvent remplir le modèle JSON et renvoyer les labels `positive`, `negative` ou `uncertain` avec justification. À l'import, le consensus est recalculé et les cas indécis ou non résolus restent exclus.
- `calculateTacticalFieldMetrics` calcule les matrices uniquement sur des labels positifs/négatifs concordants ou arbitrés, avec comptes par partie source et tests d'intégrité des données.

Il s'agit d'un lot **stratifié selon la prédiction**, utile pour trouver les erreurs, mais ses proportions et sa précision ne sont pas des estimations de prévalence en population. Les mesures décrivent seulement ce lot et dépendent de la sélection, de la population locale, des annotations et du choix du coup Stockfish. Le pilote évalue si une fourchette pertinente existe après le coup candidat ; il ne valide pas encore les occasions manquées du joueur, la qualité de Stockfish ni les performances sur l'ensemble des parties.

Les tests synthétiques vérifient l'extraction, la déduplication, l'export sans champs de prédiction, l'import du consensus et les matrices ; ils ne constituent pas une mesure terrain. Aucun résultat réel n'est disponible tant qu'un utilisateur n'a pas créé un lot à partir de ses parties et importé des annotations indépendantes.

### Labo parties réelles (juge moteur)

Depuis `/fiabilite`, le labo parties réelles (`corpusLab.ts`) construit un corpus depuis les parties analysées locales et juge chaque meilleur coup avec la variante Stockfish enregistrée. Pour chaque thème : **allumé** (le détecteur reconnaît le motif sur le meilleur coup), **prouvé** (la variante montre le motif aboutissant : prise, mat ou gain — le même standard que les annonces du Bilan via `motifProven`), **sans preuve** (allumé sans preuve : plafond de bruit des annonces, pas un faux positif confirmé — un clouage créé n'a pas besoin d'aboutir pour que le coup soit bon).

Le périmètre est le **premier coup de la variante** : une preuve qui n'arrive que plus loin dans une variante tronquée est comptée sans preuve. Aucun champ identifiant la partie (adversaire, URL, date) n'est exporté ; seuls FEN, coups et variante sortent de l'appareil, et le rejeu d'un export est local.

Une étiquette indépendante des détecteurs, **coup silencieux gagnant** (`isQuietWinningMove`), marque un meilleur coup sans prise ni échec ni promotion dont la variante gagne du matériel ou mate. Première mesure réelle sur un corpus d'un joueur (1 056 positions, 24 parties) : 103 coups silencieux gagnants, dont 9 vus par le détecteur géométrique — la zone morte mesurée, là où les puzzles Lichess n'ont rien à dire. Cette étiquette alimente la catégorie d'exercice actif `quiet-win` : positions où le meilleur coup n'a pas été joué, signal de faiblesse venant du moteur (le détecteur géométrique reste écarté des recommandations tant que sa fiabilité n'est pas prouvée). Chaque exécution du labo est conservée localement comme mesure ; l'historique affiche les deltas par thème.

Limites : ce corpus mesure **un joueur** (ses ouvertures, son niveau, ses types de position) — aucune généralisation à la fiabilité générale des détecteurs ; les variantes tronquées sous-estiment les preuves ; pièce enfermée et déviation n'ont pas d'étiquette moteur (leur évaluation demande une évaluation numérique, pas de la géométrie) et restent mesurées en allumé/sans preuve seulement.

## Protocole proposé : premier pilote

Commencer avec **un seul thème** : le pilote courant utilise les fourchettes pour éprouver le protocole avant d'élargir à d'autres motifs.

Pour chaque position candidate, Tempo conserve localement une entrée pseudonymisée comprenant :

- FEN, camp au trait, coup candidat légal (le meilleur coup Stockfish enregistré) ;
- identifiant stable local et identifiant de groupe pseudonymisé ;
- thème candidat, source du candidat et paramètres moteur/version s'ils ont servi à le produire ;
- statut de revue et justification concise.

L'export destiné aux réviseurs retire les informations de partie et la prédiction. Deux réviseurs annotent indépendamment les exemples à partir de la FEN et du coup candidat. Les catégories minimales sont :

- `positive` : le coup légal crée une fourchette selon le contrat du détecteur — au moins deux cibles adverses pertinentes (roi, pièce plus précieuse, ou pièce non défendue d'une valeur au moins égale à un fou) et pièce attaquante suffisamment sûre ;
- `negative` : ce contrat opérationnel n'est pas satisfait ;
- `uncertain` : position ambiguë ou preuves insuffisantes ; exclue des métriques jusqu'à arbitrage.

Cette annotation vérifie le motif tactique du coup candidat ; elle ne prétend pas qu'il force un gain ni ne mesure si le joueur l'a trouvé ou le coût d'un coup différent. Une divergence entre réviseurs est conservée et arbitrée ; l'accord entre deux personnes n'est pas présenté à lui seul comme une vérité absolue.

Inclure des positifs **et des négatifs**. Le pilote équilibre les positions prédites positives et négatives pour faire émerger les deux types d'erreurs. Cette sélection stratifiée empêche d'interpréter directement la précision ou les proportions observées comme des taux en population ; une future estimation populationnelle demandera un échantillon aléatoire et un protocole de pondération adapté.

Séparer développement et test final par groupe de partie (et, si possible, par joueur/source), jamais en répartissant au hasard des positions provenant de la même partie entre les deux lots. Consigner le mode de sélection pour rendre visibles les biais de recrutement.

## Mesures et rapports

Pour chaque thème, publier les comptes bruts `TP`, `FP`, `FN`, `TN`, la couverture et :

- **précision** = `TP / (TP + FP)` ;
- **rappel** = `TP / (TP + FN)` ;
- **spécificité** = `TN / (TN + FP)` ;
- les dénominateurs et le nombre de parties distinctes derrière chaque mesure.

Une métrique avec dénominateur nul reste indisponible (`null`). Présenter les résultats par thème et, lorsque l'échantillon le permet, par cadence, niveau et famille de positions. Rééchantillonner des parties entières pour l'incertitude ; ne pas traiter les demi-coups d'une même partie comme des observations indépendantes.

Pour les puzzles Lichess, garder un rapport distinct nommé « rappel indicatif sur puzzles étiquetés », avec taille d'échantillon, thèmes sources, difficulté/sélection, identifiants du lot et version de méthode. Ne pas fusionner ce chiffre avec les résultats annotés de parties réelles.

Ne pas fixer de seuil de mise en production avant d'avoir observé la ligne de base et le coût des erreurs. Définir ensuite les critères par thème, en particulier le niveau de faux positifs acceptable pour une alerte destinée au joueur.

## Suite du pilote

1. Extraire un lot depuis des parties déjà analysées, puis exporter le dossier et le modèle de réponse depuis `/fiabilite-tactique`.
2. Faire annoter chaque position à l'aveugle par deux personnes distinctes ; arbitrer les désaccords au lieu de les convertir automatiquement en négatifs.
3. Importer les réponses et examiner la matrice ainsi que les erreurs position par position avant de modifier le détecteur.
4. Après le premier audit, préparer un échantillon réservé indépendant avant de considérer un changement de détecteur comme validé.

Les données de puzzle ou de partie peuvent rester locales. Aucun pseudonyme, URL de partie ou historique privé n'est nécessaire dans un corpus partagé ou versionné.
