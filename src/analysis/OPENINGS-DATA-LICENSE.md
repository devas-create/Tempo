# Données du catalogue d'ouvertures

Le fichier `openings-eco.ts` embarque les séquences ECO provenant de
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings),
fichiers `a.tsv` à `e.tsv` (colonnes `eco`, `name`, `pgn`).

Ces données sont dédiées au domaine public sous **CC0 1.0 Universal**.
Voir le dépôt source et son fichier `COPYING.txt` :
https://github.com/lichess-org/chess-openings

Les données sont intégrées à la compilation ; aucune connexion réseau n'est
nécessaire pour reconnaître les ouvertures dans Tempo.

Le catalogue amont est en anglais. Les entrées françaises déjà définies
manuellement dans `openings.ts` sont conservées en priorité ; les autres
noms utilisent actuellement le nom anglais en attendant une traduction.
