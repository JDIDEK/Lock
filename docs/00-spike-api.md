# Spike API : ce que la spec officielle change au cahier

Date : 08/12/2026. Source : `openapi.json` publié par Deadlock API dans le dépôt `deadlock-api/openapi-clients` (branche `master`, spec version 0.1.0, 127 routes). Aucun appel réel n'a pu être fait : l'environnement cloud bloque `api.deadlock-api.com`. Les mesures réelles (tailles de réponse, coût en Mo, couverture d'un vrai compte) restent à faire depuis un poste qui a accès au réseau.

## 1. Constats

### Historique de matchs, `GET /v1/players/{account_id}/match-history`

- Champs utiles par match : `match_id`, `start_time`, `match_duration_s`, `hero_id`, `player_team`, `match_result`, `player_match_outcome`, `abandoned_time_s`, `game_mode`, `match_mode`, `low_pri_pool`, K/D/A, `net_worth`, `last_hits`, `denies`, `hero_level`, plus des champs de classement (`ranked_display_badge`, `ranked_delta`, `ranked_calibration_match`, `ranked_used_demotion_protection`).
- `player_match_outcome` donne directement le résultat comptabilisé : 0 invalide, 1 victoire, 2 défaite, 3 pénalisé, 4 groupe pénalisé, 5 non comptabilisé. **C'est la variable de résultat à utiliser.** Plus besoin de recalculer victoire/défaite à partir de `match_result` et `player_team`, ni de deviner les exclusions.
- Complétude : l'historique est complet seulement si le compte est ami avec un bot de l'API. Sinon, l'API ne renvoie que l'historique déjà stocké, qui peut être partiel. Ce risque était déjà dans le cahier ; il est confirmé.
- Quotas par IP : historique stocké 100 req/s ; via les bots 10 req/h ; `force_refetch` 1 req/h.

### Métadonnées en lot, `GET /v1/matches/metadata`

- Filtre `account_ids` + `only_filtered_players`, `limit` jusqu'à 1000 par défaut, sortie `json` ou `ndjson`.
- Options `include_*` disponibles : `info`, `more_info`, `objectives`, `mid_boss`, `player_info`, `player_kda`, `player_items`, `player_stats` (séries temporelles), `player_final_stats` (dernier échantillon seulement, « bien moins cher »), `player_death_details`, `player_damage_matrix`.
- Avec `player_info`, chaque joueur porte `pregame_hero_id` (héros verrouillé avant la fenêtre d'échange) et `hero_build_id`.
- Quota : budget partagé avec toutes les routes analytics, compté en **Mo compressés lus par la base**, × 2,7 sur cette route. Par IP : 26 000 Mo/min et 65 000 Mo/h ; 16 requêtes simultanées maximum, au-delà 429 avec `Retry-After: 1`. Les réponses en cache ne coûtent presque rien. L'en-tête `X-CH-Read-Compressed-Bytes` donne le coût réel de chaque requête.

### Métadonnées d'un match, `GET /v1/matches/{match_id}/metadata`

- Ajoute `banned_hero_ids` (les héros bannis du match), `pregame_hero_ids` et `hero_build_ids`.
- Quota par IP : depuis le cache 100 req/s ; depuis S3 **100 req / 10 s** ; depuis Steam 3 req/h. Le paramètre `disable_steam=true` empêche la requête de partir vers Steam.

### Autres routes utiles

- `GET /v1/players/steam-search` : recherche de profils Steam par pseudo ou account_id. Elle n'a pas besoin de clé côté client.
- `GET /v1/players/steam` : profils en lot (pseudo, avatar).
- `GET /v1/players/{account_id}/enemy-stats` et `mate-stats` : agrégats calculés par le serveur (adversaires et coéquipiers, victoires, liste des matchs).
- `GET /v1/analytics/hero-counter-stats` : stats héros contre héros sur la population, avec filtres de rang moyen (`min/max_average_badge`), dates (30 jours par défaut), `same_lane_filter`, et même `account_id`. Mis en cache 1 h côté serveur.
- `GET /v1/analytics/hero-ban-stats`, `hero-swap-stats`, `hero-synergy-stats` : références de population sur les bans, les échanges de héros et les synergies.
- Erreurs à gérer en plus de celles du cahier : **503** (délestage, avec `Retry-After`) et **504** (requête trop lourde : relancer la même requête échoue pendant quelques minutes, il faut **réduire les filtres**, pas réessayer).

## 2. Ce que ça change au cahier

| Sujet | Avant | Après le spike |
|---|---|---|
| Résultat d'un match | Recalculé, exclusions à deviner | `player_match_outcome` : on garde 1 et 2, on isole 0, 3, 4 et 5 avec leur motif |
| F02, URL vanity et pseudo | Abandonné (clé Steam) | **Rétabli** via `steam-search` : saisie d'un pseudo, choix dans la liste |
| Bans | Préférence individuelle, pas de donnée | `banned_hero_ids` existe par match : l'Avoid Advisor peut s'appuyer sur des bans réels |
| Échanges de héros | Non traité | `pregame_hero_id` permet d'étudier les échanges (P1) |
| Passe 2 (lot) | Options inconnues | Une requête `account_ids=<moi>` avec `player_info`, `player_items`, `player_final_stats` couvre la plupart des besoins P0/P1 |
| Passe 3 (détail) | « Au rythme du quota » | 10 req/s depuis S3 : environ 100 s pour 1 000 matchs, avec `disable_steam=true` pour ne jamais consommer le quota Steam (3 req/h) |
| Référence population | Endpoints analytics | `hero-counter-stats` filtré par rang et période : base du calcul « observé / attendu » (voir la note de méthode) |
| Erreurs | 400/404/401/403/429/5xx | + 503 délestage et 504 « réduire la requête » |

## 3. Questions encore ouvertes (mesures réelles nécessaires)

1. Coût réel en Mo d'une passe 2 pour 1 000 matchs avec les options choisies (lire `X-CH-Read-Compressed-Bytes`).
2. Part des matchs dont le détail est disponible dans S3 sans passer par Steam.
3. Un héros peut-il figurer dans les deux équipes d'un même match ? (catégorie BOTH). Le texte sur les échanges, « vers un héros non sélectionné », suggère que non. À vérifier sur données.
4. Taux de complétude de l'historique stocké pour un compte qui n'est pas ami avec un bot.
5. Les filtres `min/max_average_badge` de `hero-counter-stats` suffisent-ils pour une référence « même rang » assez fine ?
