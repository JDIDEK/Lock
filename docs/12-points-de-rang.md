# 12 — Points de rang dans la courbe

Demande (16/12) : afficher les points de rang dans le graphique d'évolution pour
le rendre plus parlant. Ce document suit la méthode habituelle : constat,
réflexion, critique, décision, avant tout code.

## 1. Constat : ce que l'API expose

Vérifié sur la spec OpenAPI et sur un compte public (743387086, 292 matchs
classés) le 16/12.

- **Par match** (`/v1/players/{id}/match-history`) : `ranked_delta`, le gain ou
  la perte de points du match (+350 / −350 en saison 2, bonus de série jusqu'à
  +480), et `ranked_display_badge`, le rang affiché **après** le match. Les deux
  sont déjà importés (`my_match.ranked_delta`, `my_match.badge`).
- **Rang actuel** (`/v1/players/{id}/rank`) : `last_match` donne le total de
  points avant et après le dernier match classé
  (`player_rank_initial_flat_progress`, `player_rank_final_flat_progress`) et
  l'intervalle de saison (`rank_interval`). Exemple : 87 075 → 86 725, −350.
- **Saisons** (`/v1/assets/ranked-seasons`) : bornes de chaque intervalle
  (saison 2 : à partir du 05/11/2026 à 21 h) et points par sous-rang (`sub_rank_xp`,
  saison 2 : 1 000 × 5 puis 1 500, soit 6 500 par palier).
- **Pas exposé** : aucun MMR caché, aucun historique de points. Le total n'est
  connu que pour le dernier match.

## 2. Réflexion

Le total après le dernier match est un point d'ancrage exact. En remontant les
matchs classés du plus récent au plus ancien et en retranchant chaque
`ranked_delta`, on obtient le total après chaque match de la saison en cours.

Contrôle sur le compte public : sur la saison 2 (139 matchs), le rang que
donnent les points reconstruits avec la grille `sub_rank_xp` (palier
`t`, sous-rang `s` à partir de `(t − 1) × 6 500 + 1 000 × (s − 1)`) est égal au
rang affiché par le jeu après chacun des 20 matchs joués sous Eternus. La
reconstruction est donc juste sur ce compte.

Sous Eternus, les sous-rangs ne suivent pas les points : le rang affiché reste
Eternus 1 jusqu'à ~69 800 points puis passe à Eternus 5, et Eternus 5 et 6 se
chevauchent (74 900 à 76 000). Ils dépendent du classement, pas d'un seuil de
points. On ne trace donc que le début d'Eternus, sans divisions au-dessus.

## 3. Critique

- **Match manquant.** Si un match classé manque en base, tous les totaux plus
  anciens sont faux d'autant. Parade : contrôle de cohérence ci-dessus sur
  chaque match sous Eternus (écart d'au plus un sous-rang, toléré pour les
  boucliers de rétrogradation) ; au moindre écart plus grand, la courbe reste
  en rangs, sans points.
- **Ancre absente.** Si le dernier match classé de l'API n'est pas encore
  importé, ou si l'API est hors ligne sans cache, on ne peut rien ancrer : la
  courbe reste en rangs.
- **Saisons.** Les points repartent à chaque saison ; mélanger deux saisons
  dessinerait une chute qui n'a pas eu lieu. La courbe en points ne montre que
  l'intervalle en cours, ce qui est aussi ce que le joueur veut suivre.
  L'historique des saisons passées reste lisible dans la vue Matchs.
- **Lisibilité.** L'axe en points garde les emblèmes de palier et les
  divisions de sous-rang (sous Eternus) : on lit toujours le rang, et la pente
  montre en plus la progression à l'intérieur d'un sous-rang, invisible en
  crans.
- **Pas de score inventé.** Les points sont ceux du jeu, rien n'est estimé. Les
  pastilles 7 et 30 jours passent en points (somme exacte des `ranked_delta`).

## 4. Décision

1. `rank.ts` garde dans le cache du rang le match, le total et l'intervalle du
   dernier match classé ; `loadRankedSeasons` lit les saisons (cache 7 jours).
2. `rankPoints` (pur, testé) reconstruit les totaux de l'intervalle en cours et
   renvoie `null` si l'ancre manque ou si le contrôle échoue.
3. La courbe prend une échelle : en points (axe des totaux, paliers et
   divisions de la grille de la saison) ou en rangs (comme avant).
4. Affichage comme en jeu (demande du 16/12) : le rang et les points dans la
   division (« Ascendant 4 · 785 / 1 000 pts »), jamais le total. Dans
   Eternus, points depuis le début du palier (« 21 725 pts dans Eternus »).
   Infobulle : gain ou perte du match et division. Pastilles : points sur 7 et
   30 jours.
