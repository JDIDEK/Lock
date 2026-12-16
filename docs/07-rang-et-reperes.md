# Rang réel et repères de niveau

Date : 16/12/2026. Demande de josselin : afficher le vrai rang, et des repères (« suis-je bon en âmes par minute ? ») répartis dans plusieurs vues, avec des graphes. Mesures faites le 16/12/2026 sur l'API. Même ordre que les autres notes : réflexion, critique, décision.

## 1. Ce que font les autres (lu dans le code)

- **OpenDota** (`svc/util/buildMatch.ts`, `queries.ts`) : pour chaque héros, tranche de rang et rôle, les valeurs de chaque match (GPM, kills/min…) sont rangées dans un ensemble trié sur une fenêtre glissante. Un match est situé en percentile dans cet ensemble.
- **deadlock-api** (site, `lib/playstyle.ts`, `lib/distribution-percentile.ts`) : percentile d'un joueur parmi tous les joueurs sur les mêmes filtres, interpolé entre les percentiles P1 à P99 que renvoie `/v1/analytics/player-stats/metrics`. Le radar compare une moyenne de joueur à une distribution de matchs isolés (voir la critique §3).
- Aucun des deux ne donne d'intervalle sur ces percentiles.

## 2. Rang réel

**Réflexion.** La Vue d'ensemble affiche le badge médian *des matchs* (badge moyen des 12 joueurs). Ce n'est pas le rang du joueur. Deux sources donnent le vrai :

- `/v1/players/{id}/rank` : rang à la fin du dernier match classé (mesuré : 0,5 s, `{"badge":116,"rank":11,"subrank":6,"last_match":{...}}` pour le compte de test). En Eternus, le sous-rang est un percentile recalculé chaque jour par Valve.
- `my_match.badge` (déjà importé, `ranked_display_badge`) : le rang affiché à chaque match classé. 299 matchs sur 427 l'ont pour le compte de test ; les non classés n'en ont pas.

**Critique.** L'endpoint est plus à jour (il compte le dernier match même s'il n'est pas encore importé) mais demande le réseau. L'historique local permet une courbe sans aucun appel.

**Décision.**

- Rang actuel = endpoint, mis en cache (`ref_cache`, une entrée par compte), rafraîchi au plus une fois par heure à l'ouverture de la Vue d'ensemble. Hors ligne : le dernier `my_match.badge` connu. La source et la date sont écrites sous le rang.
- Courbe de rang dans la Vue d'ensemble : rang affiché à chaque match classé, en escalier, sur l'axe ordinal des badges (Initiate 1 → Eternus 6). C'est un fait, sans estimation : aucune couleur.
- Le badge moyen des matchs reste dans la Meta (c'est lui qui conditionne la référence), plus dans le bandeau d'identité.

## 3. Repères

**Réflexion.** Question : « sur ce héros, est-ce que je fais plus ou moins d'âmes, de dégâts, de morts… que les joueurs du même héros dans des matchs du même niveau ? ». `/v1/analytics/player-stats/metrics?bucket=hero` renvoie, par héros, la moyenne, l'écart type et les percentiles P1, 5, 10, 25, 50, 75, 90, 95, 99 de chaque statistique, **sur des matchs isolés** (vérifié dans le code de l'API : « distribution over single matches »). Mesuré : 44 héros en une requête, 330 Ko, 1,3 à 2,7 s. Mes valeurs locales ont la même définition (âmes finales / durée en minutes, précision = tirs touchés / tirés, dégâts aux héros finaux) : vérifié sur 6 matchs, mêmes ordres de grandeur que les médianes de référence.

**Critique.**

- *Moyenne contre matchs isolés.* Comparer ma moyenne sur 40 matchs à la distribution de matchs isolés exagère tout : une moyenne varie beaucoup moins qu'un match, elle sort vite des P10/P90 sans rien de remarquable. C'est l'erreur du radar de deadlock-api. On compare donc **chaque match à la distribution des matchs**, puis on résume les percentiles obtenus.
- *Résumé.* Si je jouais comme la population, mes percentiles par match suivraient une loi uniforme sur 0–100, de médiane 50. On résume par la **médiane de mes percentiles**, avec son intervalle à 95 % par les statistiques d'ordre (loi binomiale, exact, sans hypothèse de forme). Le test associé est le test des signes (part de mes matchs au-dessus de la médiane de référence).
- *Niveau de la référence.* Chaque match est comparé à la distribution de **son** palier de badge moyen (bande de 6 sous-rangs) et de **son** mois, comme la Meta (patchs, meta). Mesuré : en Eternus sur novembre, 254 à 2 052 matchs par héros (médiane 867) ; bien plus aux paliers inférieurs. Assez pour P5–P95 ; P1 et P99 restent approximatifs.
- *Effectif non renvoyé.* L'endpoint ne donne pas le nombre de matchs par héros. Un héros sans données renvoie des valeurs nulles : il est alors marqué « pas de référence », sans repli silencieux.
- *Interpolation.* Entre deux percentiles connus, interpolation linéaire. Sous P1 ou au-dessus de P99 on ne sait rien de plus : la valeur est bornée (0,5 ou 99,5) et affichée « < P1 » ou « > P99 ».
- *Sens.* Pour les morts et les dégâts subis, moins vaut mieux. Tout est affiché comme « mieux que X % des joueurs », retourné quand il le faut, pour qu'une barre à droite veuille toujours dire mieux.
- *Comparaisons multiples.* 10 statistiques par héros : test des signes, puis Benjamini-Hochberg sur les statistiques affichées, comme la Meta. « Signal » si q < 0,10, au moins 10 matchs et une médiane à au moins 10 points de 50 (avec 140 matchs, un écart de 3 points serait « significatif » sans rien vouloir dire). La couleur se mérite (ADR 0007) : jade ou rose seulement sur un signal.
- *Ce que ça ne dit pas.* Un percentile élevé en âmes peut venir du style (farmer) plutôt que du niveau. Ce sont des repères, pas une note globale : pas de score agrégé, pas de radar (un radar invente une aire qui dépend de l'ordre des axes).

**Statistiques retenues (10).** Âmes par minute, dégâts aux héros par minute, kills, morts, assists, KDA, précision, taux de tirs critiques (headshots), dégâts aux objectifs par minute, last hits. Les soins par minute sont écartés pour l'instant : la plupart des héros n'en font presque pas, la distribution est surtout faite de zéros.

**Décision : trois vues.**

1. **Vue « Repères »** (nouvelle, Ctrl+2 ; Meta, Lab et Matchs passent à Ctrl+3, 4 et 5) : choix du héros et de la période. Tableau : statistique, ma valeur médiane, bande de percentile 0–100 (repère à 50, point = médiane de mes percentiles, trait = intervalle), « mieux que X % », nombre de matchs. Une statistique choisie ouvre deux graphes : la distribution de la population (silhouette tracée depuis les percentiles) avec mes matchs en points ; mes percentiles match par match dans le temps, avec la médiane glissante sur 10 matchs.
2. **Tiroir d'un match** (Matchs) : les percentiles de ce match, une barre par statistique, comparés à son palier et son mois.
3. **Vue d'ensemble** : rang réel et courbe de rang (§2) ; une ligne « points forts / points faibles » listant seulement les signaux, avec un lien vers Repères.

Cache : `ref_cache`, route `/v1/analytics/player-stats/metrics`, une entrée par (mois, palier), seulement les 10 statistiques gardées (≈ 40 Ko). Mois terminé : définitif ; mois en cours : rafraîchi une fois par jour.
