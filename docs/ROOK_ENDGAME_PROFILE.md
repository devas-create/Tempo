# Profil géométrique des finales de tours

Le module `src/analysis/rookEndgame.ts` décrit des faits directement vérifiables dans une finale classée matériellement comme finale de tours :

- nombre et cases des tours de chaque camp ;
- statut de la colonne de chaque tour (ouverte, semi-ouverte, fermée) ;
- tour située sur la septième rangée (blancs) ou la deuxième (noirs) ;
- pions passés selon le critère géométrique des pions adverses sur la même colonne ou les colonnes adjacentes ;
- tour placée derrière un pion passé de son camp sur la même colonne.

## Limites

Ces indicateurs sont descriptifs. Une tour sur la septième rangée n'est pas automatiquement active ; une colonne ouverte n'est pas automatiquement exploitable ; être derrière un pion passé ne prouve pas que le placement est optimal. Le module ne détecte pas les positions théoriques, les forteresses, les ponts de Lucena, la défense de Philidor, ni les résultats gagnants/nuls.

Le corpus de test est synthétique et sert à la non-régression. Il ne constitue pas une mesure de précision terrain. Les positions ambiguës ou les exceptions échiquéennes doivent être évaluées séparément avant d'ajouter des conclusions pédagogiques.
