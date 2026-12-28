# Tempo

App d'entraînement aux échecs : entre ton pseudo Chess.com, Stockfish analyse tes parties dans ton navigateur et t'explique où tu perds des points. 100 % local — aucune donnée n'est envoyée ailleurs (hors appels à l'API publique de Chess.com pour récupérer tes parties).

## Stack

- React 19 + TypeScript + Vite
- react-router-dom 7 (routing en mode hash, pas de serveur requis)
- Moteur : Stockfish.js (WebAssembly, avec repli asm.js), tournant dans un Web Worker
- chess.js (règles, PGN) + react-chessboard (échiquier)
- Stockage local, sans serveur : réglages dans `localStorage` (`tempo.settings` : langue fr/en, thème auto/clair/sombre, ton du coach, classement visé, pseudo, thème d'échiquier) ; parties analysées et progression d'entraînement dans IndexedDB, avec migration automatique depuis `localStorage` et repli sur `localStorage` si IndexedDB est indisponible
- Déploiement : GitHub Pages (workflow `deploy.yml`), PWA avec service worker (réseau d'abord, cache en secours)

## Démarrer

```bash
npm install
npm run dev
```

Puis ouvrir http://localhost:5173

## Build de production

```bash
npm run build     # vérifie les types (tsc) puis construit avec Vite
npm run preview
```

Ce même build est lancé automatiquement sur chaque pull request (`.github/workflows/ci.yml`).

## Structure

```
src/
  main.tsx              point d'entrée + routing
  SettingsProvider.tsx  contexte réglages
  settings.ts           schéma des réglages, thèmes d'échiquier, localStorage (réglages uniquement)
  i18n.ts               traductions fr/en
  coach.ts              phrases du coach (gabarits ; à remplacer par un LLM plus tard)
  components/           Layout, Logo, Board (échiquier + flèches), Charts (radar, courbe d'Elo)
  pages/                Home, Import, Bilan, Parties, Analyse, Exercices, Puzzles, Play, Openings, Concepts, Concept, Réglages
  chess/                import Chess.com / Lichess, lecture des PGN, classement des erreurs
  engine/               enveloppe autour du worker Stockfish
  analysis/             analyse des parties, métriques, diagnostics de compétences,
                        détection de motifs tactiques (fourchette, échec double, pièce en prise, clouage, mat en N coups,
                        promotion, attaque à la découverte, enfilade),
                        recommandations d'entraînement, sélection de problèmes Lichess,
                        suivi du transfert entraînement → parties (trainingFollowUp)
  data/                 storage.ts (IndexedDB + cache mémoire), parties analysées, progression d'entraînement, fiches concepts
public/engine/          moteur Stockfish
```

## Écrans

| Route | Écran | Ce que fait l'écran |
|---|---|---|
| `/` | Accueil | Saisie du pseudo Chess.com, démo |
| `/import` | Import | Récupère les dernières parties Chess.com à la cadence choisie (rapide, blitz ou bullet) et les analyse avec Stockfish (profondeur 12, puis 18 sur les moments clés). À l'ouverture du site, les nouvelles parties de toutes les cadences sont détectées et analysées automatiquement (au plus 3, une vérification toutes les 6 heures), avec un bandeau discret |
| `/bilan` | Bilan | Profil du joueur, filtrable par cadence (rapide, blitz, bullet) : courbe d'Elo, estimation du niveau réel (parties notées de la cadence + bots, échelle cohérente — les puzzles Lichess restent affichés à part), style de jeu déduit de tes décisions (pression sur le roi, volatilité, manœuvres, défense sous pression — séparément avec les Blancs et les Noirs, mesures brutes affichées), radar de compétences, priorités, plan d'entraînement, tactique motif par motif (jouées / manquées) |
| `/parties` | Parties | Liste des parties analysées |
| `/parties/:id` | Analyse | Rejouer une partie, courbe d'évaluation, moments clés (balayage tactile sur mobile), explications du coach, et transformation d'une erreur en exercice |
| `/exercices` | Exercices | Entraînement sur tes propres erreurs, occasions tactiques manquées et menaces adverses, avec suivi de progression, révisions espacées et mesure du transfert vers tes parties |
| `/puzzles` | Problèmes | Problèmes Lichess choisis d'après tes faiblesses, avec flèche du coup précédent et échiquier libre après la fin |
| `/jouer` | Jouer | Parties contre des bots Stockfish de styles variés, avec objectifs d'entraînement ciblés sur tes points faibles et mode coach. Le niveau conseillé vient de ton niveau réel estimé (ajusté par tes résultats), et le mode adaptatif recalcule à chaque partie le défaut à faire travailler en alternant tes points faibles |
| `/ouvertures` | Ouvertures | Comment tu démarres tes parties et où apparaissent tes premières erreurs |
| `/concepts` | Concepts | Fiches concepts (tactique, position, finales) |
| `/reglages` | Réglages | Langue, thème, ton du coach, classement visé, échiquier |

## Limites connues

- L'analyse est en deux passes : une passe à profondeur fixe (12) sur toute la partie pour repérer les erreurs, puis une ré-analyse à profondeur 18 des seuls moments clés du joueur (gaffes et erreurs, au plus 6 par partie, triés par gravité) pour bien qualifier ce qu'il fallait jouer (meilleur coup, variante, mat forcé). Si la ré-analyse échoue, la partie garde la profondeur 12 sans échouer.
- Huit motifs tactiques sont suivis : fourchette, échec double, clouage, promotion, attaque à la découverte et enfilade (géométrie validée par chess.js), plus les **mats en N coups** et les **sacrifices**, lus dans la ligne de Stockfish (champs `bestMate`/`afterMate` et variante stockée, 10 demi-coups). Ce sont des indices, pas des preuves de gain forcé. Une occasion n'est comptée « manquée » que si elle a coûté au moins 10 points de chances de gain. Les parties analysées avant cette version n'ont pas ces données : elles gardent le mat en 1 géométrique et aucun sacrifice, il faut les ré-analyser. Un sacrifice n'est compté « trouvé » que si le coup joué est celui de Stockfish. Restent à faire : déviation, attraction, coup silencieux, zugzwang, pièce enfermée.
- L'ouverture n'est pas traitée à part : Stockfish juge tous les coups de la même façon.
- Les révisions espacées des exercices personnels utilisent **FSRS** (ts-fsrs) : l'historique local des tentatives est rejoué pour planifier chaque révision selon la mémoire estimée (réussite autonome → Good, exercice aidé → Hard, solution montrée → Again avec retry court). L'ancien scheduler à intervalles fixes reste disponible en shadow pour la comparaison en CI. Aucun nouveau format de sauvegarde ni serveur n'est nécessaire.
- Les exercices « voir les menaces » ne retiennent que les positions où une pièce importante est attaquée, sans défense, et capturable légalement. Les positions ambiguës ou où le joueur est déjà en échec sont écartées : c'est un détecteur conservateur, pas une analyse complète de toutes les menaces stratégiques.
- Les données restent sur l'appareil et le navigateur utilisés : pas de synchronisation entre appareils (elle demandera des comptes et un serveur, plus tard).

## Licence

Code applicatif : libre. Moteur Stockfish : [GPL](https://github.com/nmrugg/stockfish.js) — les fichiers dans `public/engine/` en relèvent.
