# Corpus de référence des diagnostics de finales

## Ce que contient le corpus

`src/analysis/endgameReferenceCorpus.json` contient des positions FEN synthétiques construites manuellement pour verrouiller le comportement attendu des primitives actuelles :

- classification matérielle prudente des finales ;
- détection limitée de l'opposition directe sur une rangée ou une colonne.

Chaque fixture possède un identifiant, une FEN, une réponse attendue et une justification lisible. Le script `npm run test:endgame-reference-corpus` compare les sorties réelles aux annotations et calcule TP, FP, FN, TN, précision, rappel, spécificité et F1, par classe et pour l'opposition.

## Limites importantes

Ce corpus est un **jeu de régression synthétique**, pas un benchmark de précision sur des parties réelles. Les positions sont simples et fabriquées pour couvrir des cas positifs et négatifs ciblés. Les métriques affichées décrivent uniquement ces fixtures ; elles ne doivent pas être présentées comme la précision générale de Tempo.

Le corpus ne valide pas encore :
- la qualité stratégique d'une finale ;
- si l'activité du roi est bonne dans le contexte ;
- les finales de tours théoriques, forteresses, zugzwang ou courses de pions ;
- la détection d'occasions manquées à partir des coups réellement joués.

## Étape suivante pour une validation terrain

Construire un corpus séparé à partir de positions issues de parties Chess.com, avec pour chaque exemple :
1. la FEN et le demi-coup source ;
2. le thème candidat et le camp concerné ;
3. une annotation positive ou négative ;
4. une justification échiquéenne ;
5. une provenance vérifiable et un statut de revue indépendante.

Les positions litigieuses doivent pouvoir être marquées « indéterminées » et exclues des métriques jusqu'à arbitrage. Il faudra séparer strictement les fixtures synthétiques, les positions de parties annotées et les données de terrain non annotées.
