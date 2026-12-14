# Tempo

App d'entraînement aux échecs : entre ton pseudo Chess.com, Stockfish analyse tes parties dans ton navigateur et t'explique où tu perds des points. 100 % local — aucune donnée n'est envoyée ailleurs.

## Stack

- React 18 + TypeScript + Vite
- react-router-dom (routing en mode hash, pas de serveur requis)
- Moteur : Stockfish.js (WebAssembly, avec repli asm.js), tournant dans le navigateur
- Réglages persistés dans `localStorage` (`tempo.settings`) : langue (fr/en), thème (auto/clair/sombre), ton du coach, classement visé, pseudo

## Démarrer

```bash
npm install
npm run dev
```

Puis ouvrir http://localhost:5173

## Build de production

```bash
npm run build
npm run preview
```

## Structure

```
src/
  main.tsx              point d'entrée + routing
  SettingsProvider.tsx  contexte réglages (langue, thème, ton, cible, pseudo)
  settings.ts           schéma des réglages + localStorage
  i18n.ts               traductions fr/en
  components/           Layout, Logo, SoonPage
  pages/                Home, Import, Bilan, Parties, Analyse (partie), Exercices, Concepts, Concept (fiche), Settings
  coach.ts              phrases du coach (à remplacer par un LLM plus tard)
  components/Board.tsx  échiquier + flèches
  data/concepts.ts      fiches concepts
public/engine/          moteur Stockfish (chargé par l'écran d'analyse)
```

## Écrans

| Route | Écran | État |
|---|---|---|
| `/` | Accueil — saisie du pseudo Chess.com | ✅ |
| `/import` | Analyse des parties par Stockfish | 🚧 à venir |
| `/bilan` | Résumé des points perdus | 🚧 à venir |
| `/parties` | Liste des parties analysées | 🚧 à venir |
| `/exercices` | Entraînement | 🚧 à venir |
| `/concepts` | Fiches concepts (tactique, position, finales) | ✅ |
| `/reglages` | Réglages | ✅ |

## Licence

Code applicatif : libre. Moteur Stockfish : [GPL](https://github.com/nmrugg/stockfish.js) — les fichiers dans `public/engine/` en relèvent.
