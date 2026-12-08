# ADR 0003 : ingestion en trois passes

Statut : accepté après mesures réelles (08/12/2026). Voir `docs/00-spike-api.md`.

## Contexte

L'objectif est d'avoir les données les plus pertinentes possibles, sans jamais dépasser les quotas de l'API ni bloquer l'interface.

## Options étudiées

1. **Tout en une passe, match par match** (`/v1/matches/{id}/metadata`) : données complètes, mais l'interface reste vide tant que l'import n'est pas fini.
2. **Uniquement le lot** (`/v1/matches/metadata?account_ids=…`) : rapide et riche, mais sans morts détaillées ni bans.
3. **Trois passes de richesse croissante**, chacune utile seule.

## Critique

- L'option 3 est plus complexe : il faut une file persistée et une fusion idempotente des données. C'est le prix d'une interface utile dès les premières secondes, et ce besoin existe de toute façon pour la reprise après fermeture (F04).
- La passe 2 consomme un budget compté en Mo lus par la base : il faut demander `include_player_final_stats` (bon marché) plutôt que `include_player_stats` (séries temporelles complètes), sauf besoin réel.

## Décision

1. **Historique** : `/v1/players/{id}/match-history`. Résultat via `player_match_outcome`, dérivé de `match_result == player_team` quand il vaut 0 (historique antérieur au 31/07/2026).
2. **Lot**, deux requêtes `/v1/matches/metadata?account_ids=<moi>`, tranches de 1 000 par `min/max_match_id` :
   - `only_filtered_players=false` + `include_player_info` : composition des 12 joueurs et bans (≈ 280 Mo de budget mesuré) ;
   - `only_filtered_players=true` + `include_player_items` + `include_player_final_stats` : mon détail (≈ 940 Mo).
3. **Détail** : `/v1/matches/{id}/metadata?disable_steam=true`, les 100 matchs les plus récents d'abord, 80 req/10 s au plus (sous la limite de 100/10 s). Environ 1 Mo de JSON par match : on extrait les morts, mes séries et ma ligne de la matrice de dégâts, **le brut n'est jamais stocké**. Les bans ne sont pas dans cette route (`null`), ils viennent du lot.

Toutes les passes respectent `Retry-After` sur 429 et 503 ; un 504 n'est jamais relancé à l'identique.
