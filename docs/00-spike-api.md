# Spike API : mesures réelles

Date : 08/12/2026. Première version écrite à partir de la spec seule (`openapi.json`, 127 routes) ; cette version la remplace après de vrais appels à `api.deadlock-api.com`, depuis une session cloud avec accès réseau.

**Échantillon.** Un compte public du classement Europe (rang 3, Eternus), choisi parce qu'il a un historique long et des parties classées et non classées. 404 matchs, du 17/05 au 04/12/2026. Un seul compte : les chiffres de structure (champs, formats) sont fiables, les proportions (bans renseignés, outcome manquant) sont propres à ce compte et à revérifier sur d'autres, dont celui de josselin.

**Éthique d'usage.** API communautaire gratuite : une quarantaine de requêtes au total pour ce spike, aucun test de charge. Les quotas annoncés par la spec n'ont pas été poussés jusqu'au 429 volontairement.

## 1. Mesures

### Historique, `GET /v1/players/{id}/match-history`

- 404 matchs en une requête, 245 Ko, 0,4 s. En cache Cloudflare 5 min (`cache-control: max-age=300`). Pas de pagination.
- `called-steam: false` dans la réponse : l'historique vient du stock de l'API.
- **`player_match_outcome` vaut 0 pour 119 matchs sur 404 (29 %)**. Ce sont tous des non classés, tous antérieurs au 31/07/2026 ; aucun 0 après cette date. Le champ n'était donc pas rempli avant cette date, ce n'est pas un « match invalide ». La v1 du spike disait « plus besoin de recalculer le résultat » : **c'est faux pour l'historique ancien.**
- Sur les 285 matchs où le champ est rempli, la règle `match_result == player_team` donne le même résultat dans 284 cas sur 284 hors abandon (le seul autre cas est un abandon, outcome 3, avec `abandoned_time_s > 0`). Zéro désaccord sur 284 : par la règle de trois, le taux de désaccord réel est inférieur à 1,1 % (IC 95 %).
- `match_mode` est numérique (4 classé, 1 non classé), `start_time` en secondes Unix.
- `abandoned_time_s` vaut `null` (118 fois) ou un entier : `null` ≠ 0, à normaliser.
- `ranked_display_badge` : `null` en non classé, 0 pendant les 7 matchs de calibration (`ranked_calibration_match` décompte de 7 à 1). Badge = palier × 10 + sous-rang (116 = Eternus 6).

### Lot, `GET /v1/matches/metadata`

Coût lu dans `X-CH-Read-Compressed-Bytes`, avant le multiplicateur × 2,7 de cette route.

| Requête (`account_ids=<compte>`, `limit=1000`) | Coût base | × 2,7 | Réponse | Temps |
|---|---|---|---|---|
| `only_filtered_players=true`, `player_info` | 119 Mo | 320 Mo | 2,0 Mo | 0,9 s |
| idem + `player_items` + `player_final_stats` | 349 Mo | 942 Mo | 5,1 Mo | 1,3 s |
| `only_filtered_players=false` (12 joueurs), `player_info` | 103 Mo | 280 Mo | 2,2 Mo (gzip) | 0,9 s |

- Budget par IP : 26 000 Mo/min et 65 000 Mo/h. La passe complète (les deux requêtes utiles, ~1 200 Mo) tient **50 fois par heure**. Pas de souci pour un utilisateur ; le coût semble dominé par le parcours de la table, pas par le nombre de matchs du compte (à confirmer sur un second compte).
- `include_info` et `include_player_kda` n'ont rien ajouté : la troisième variante testée avait la même taille au octet près.
- **`only_filtered_players=true` ne renvoie que mon joueur** : pas de héros adverses ni alliés. Pour l'observé / attendu contre un héros, il faut `false`.
- Formats différents de l'historique : `start_time` en texte `"2026-12-04 19:05:53"` (UTC, vérifié contre l'horodatage Unix), `match_mode` en texte (`"Ranked"`), équipes en `"Team0"`.
- Dans le lot, `player_match_outcome` est en texte (`Win`, `Loss`, `Invalid`, `NotScored`, `Penalized`, `PenalizedParty`) et suit le même trou historique : `Invalid` pour 29 % des joueurs. `pregame_hero_id` n'est présent que pour 31 % des joueurs (1 523 sur 4 848) ; parmi eux, 20 % ont changé de héros. `final_stats` contient aussi des objets imbriqués. Voies : 1, 4 et 6, quatre joueurs chacune.
- Les joueurs portent `pregame_hero_id`, `hero_build_id`, `player_match_outcome`, l'état de rang avant/après (`player_rank_initial_display_rank`, `player_rank_final_flat_progress`…), `items` (avec `net_worth_at_buy`), `final_stats` (dégâts, soins, or par source, tirs, etc.).
- **Bans** : `banned_hero_ids` est rempli pour 156 matchs sur 404 (classé 124/276, non classé 32/128), sans lien net avec la date. Une liste vide ne veut donc pas dire « aucun ban » : la donnée est manquante, et on ne sait pas pourquoi.
- **Même héros dans les deux équipes** : 0 match sur 404 (12 joueurs chacun), soit moins de 0,75 % des matchs au seuil de 95 % (règle de trois). Cohérent avec un héros unique par partie : la catégorie BOTH du cahier est abandonnée.

### Détail d'un match, `GET /v1/matches/{id}/metadata?disable_steam=true`

- 11 matchs tirés à intervalle régulier dans l'historique (1 sur 40) : **11 disponibles, aucun appel à Steam**. Intervalle de Wilson à 95 % pour la disponibilité : 74 % à 100 %. Échantillon petit, à refaire sur le compte de josselin.
- **Taille : 0,7 à 1,3 Mo de JSON par match**, 230 Ko en gzip. 0,4 à 0,7 s par requête. Ce qui pèse : `players` (535 Ko, dont `stats` ≈ 31 Ko par joueur), `match_paths` (520 Ko, positions), `damage_matrix` (294 Ko).
- `stats` : séries d'environ 9 points (toutes les 3 min puis toutes les 5, plus la fin).
- `death_details` : temps, positions du mort et du tueur, slot du tueur, temps pour tuer.
- **`banned_hero_ids` vaut `null` ici**, même pour un match où le lot en donne quatre. Les bans ne viennent que du lot.
- Au quota S3 (100 req / 10 s), 1 000 matchs ≈ 100 s et ≈ 230 Mo transférés. Stockés bruts, ce serait ≈ 1 Go.

### Autres routes

- `steam-search?search_query=…` : fonctionne, renvoie `account_id`, pseudo, avatars. Réponse lourde (228 Ko pour une recherche), en cache 1 h.
- `enemy-stats` : fonctionne, adversaires avec victoires, matchs et liste des `match_id`.
- `analytics/hero-stats` et `hero-counter-stats` : 30 derniers jours par défaut. Effectifs mesurés (voir §2.3).
- **Assets** : `assets.deadlock-api.com` n'a plus d'enregistrement DNS. Les assets sont sous `api.deadlock-api.com/v1/assets/*` (heroes, items, ranks…), images sur `assets-bucket.deadlock-api.com` (PNG et WebP). `heroes` renvoie 65 entrées dont des héros non jouables : filtrer `player_selectable && !in_development`. `items` pèse 6,5 Mo : à mettre en cache et ne recharger qu'au changement de `client-versions`.
- En-têtes : aucun en-tête de quota restant (`X-RateLimit-*`). Seuls `Retry-After` (sur 429/503), `cf-cache-status` et `X-CH-*` sont exploitables.

### Second compte (mesures de l'étape 3 du lot L2)

Compte adverse tiré des `enemy-stats` du premier, beaucoup plus actif : 4 637 matchs depuis le 21/06/2024.

- **Outcome à 0 pour 79 % de l'historique** (3 665 matchs), le dernier le 30/07/2026 : la date de coupure est confirmée, et la part de résultats dérivés dépend surtout de l'ancienneté du compte.
- Modes rencontrés : `match_mode` 1, 2, 3 et 4 ; `game_mode` 4 (Street Brawl, 8 joueurs, 46 matchs). Les codes suivent l'ordre des énumérations de la spec (`ActiveMatchMode`, `ActiveMatchGameMode`), ce qui permet de traduire le texte du lot sans deviner.
- **Le coût de la passe 2 croît avec le nombre de matchs** : pour une tranche de 1 000 matchs, 258 Mo (2a) et 855 Mo (2b), contre 104 et 346 Mo pour 404 matchs. Soit environ 0,26 et 0,86 Mo par match avant le × 2,7. Pour ce compte entier : ≈ 14 Go de budget, sous le plafond horaire de 65 Go, mais l'import doit être découpé par tranches et suivi.
- Import complet réel du premier compte avec le moteur du lot L2 (passes 1 à 3) : 115 s, 0 rejet, 0 échec. Détail disponible sans Steam pour 284 matchs sur 284 demandés (Wilson 95 % : au moins 98,7 %).
- Import réel de bout en bout avec le code du lot L2 : 0 rejet sur 4 637 matchs d'historique et sur 1 000 matchs de chaque passe 2, 1,3 à 2,3 s par tranche.

## 2. Ce que ça change

### 2.1 Résultat d'un match

**Réflexion.** 29 % de l'historique de ce compte n'a pas d'outcome officiel. Les exclure biaiserait la période (tout l'ancien non classé disparaît) ; les recoder sans contrôle reviendrait à imputer.

**Critique.** La règle `match_result == player_team` est validée à 284/284 sur la période où les deux existent, mais elle ne voit pas les pénalités (3, 4) ni les non comptabilisés (5). Avant juillet, on ne peut donc distinguer que victoire, défaite et abandon (`abandoned_time_s > 0`).

**Décision.** Un résultat dérivé, avec sa source :
- outcome 1 à 5 → on le garde, `source = api` ;
- outcome 0 → abandon si `abandoned_time_s > 0`, sinon victoire ou défaite selon `match_result == player_team`, `source = derive` ;
- la population par défaut reste victoire + défaite, quelle que soit la source ; la part dérivée est affichée dans la couverture.

### 2.2 Ingestion

- Passe 2 en **deux requêtes** : (a) `only_filtered_players=false` + `player_info` pour la composition des 12 joueurs et les bans ; (b) `only_filtered_players=true` + `player_items` + `player_final_stats` pour mon détail. On n'envoie plus `include_info` ni `include_player_kda`.
- Passe 3 : **on ne stocke jamais le JSON brut**. On extrait ce qui sert (morts, séries de mon joueur, matrice de dégâts me concernant) et on jette le reste. `match_paths` n'est pas extrait tant qu'aucune fonctionnalité ne l'utilise.
- Normalisation à l'entrée : horodatages en entier Unix UTC, modes et équipes en entiers, `null` et 0 distingués là où ils ont un sens différent (badge 0 = calibration).
- Assets : nouvelle URL, cache local, filtre des héros jouables.

### 2.3 Référence de population

Effectifs mesurés sur 30 jours :

| Filtre de rang moyen | Héros : n médian (min) | Paires héros/adversaire : n médian (p10) |
|---|---|---|
| Eternus, badges 111–116 | 690 (207) | 37 (22) |
| Un seul badge (114) | 17 (3) | non mesuré |
| Emissary, badges 71–76 | 21 368 (6 521) | non mesuré |

**Conséquence pour la note de méthode.** Elle supposait « plusieurs milliers de matchs par paire », donc une référence sans incertitude. C'est vrai au milieu du classement, **faux en haut** : à Eternus, la paire médiane a 37 matchs sur 30 jours, et le découpage mensuel prévu la réduit encore. La note de méthode est corrigée en conséquence (§4).

### 2.4 Bans

Les bans réels existent mais sont renseignés pour 39 % des matchs de ce compte, sans qu'on sache pourquoi. L'Avoid Advisor peut s'en servir comme information, pas comme mesure complète : les taux se calculent sur les seuls matchs renseignés, avec leur effectif affiché.

## 3. Questions encore ouvertes

1. Les proportions (outcome manquant, bans renseignés, détail disponible) sur le compte de josselin et sur un compte moins actif.
2. Complétude de l'historique pour un compte qui n'est pas ami avec un bot : sans vérité terrain, ce n'est pas mesurable depuis l'API seule. Piste : comparer au nombre de matchs affiché dans le jeu par josselin.
3. Le comportement réel au-delà des quotas (429, `Retry-After`) : à observer en usage, pas à provoquer.

## Compléments du 14/12/2026 (premier test sous Linux)

Mesures refaites parce que l'import des compositions échouait sous Linux alors qu'il passait sous Windows le 08/12.

- **Gros lots refusés.** `/v1/matches/metadata` avec joueurs (compte public 743387086) : 100 matchs en 8,8 s, 250 en 18,2 s, 500 → 504 de Cloudflare après 22,7 s, 1 000 → 504 immédiat. Le lot de 1 000 retenu le 08/12 ne passe plus. Lot ramené à 100 (facteur 2 sous le délai de Cloudflare).
- **Le 504 arrive sans en-tête CORS.** La page d'erreur de Cloudflare ne porte pas `access-control-allow-origin` : dans la webview, `fetch` échoue comme une coupure réseau, sans code HTTP. L'import traite donc un échec réseau sur un lot réductible comme un 504 : il réduit le lot de moitié au lieu de relancer à l'identique. Ce n'était pas propre à Linux : Windows aurait eu le même échec aujourd'hui.
- **Références de population lentes.** `hero-counter-stats` pour un mois : 0,4 s le 08/12, 10 à 20 s aujourd'hui, quelle que soit la bande de badges demandée (un badge, un palier ou tous) : le serveur parcourt le mois entier. Le premier calcul de la vue Meta prend donc plusieurs minutes quand l'API est chargée. Les téléchargements sont désormais relancés (2, 5 puis 10 s d'attente) et limités à 2 en parallèle ; ils restent en cache, donc un calcul interrompu reprend où il s'était arrêté.
