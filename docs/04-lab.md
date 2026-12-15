# Data Lab : cadrage

Date : 14/12/2026. Cahier v2, §8 (F13 à F17). Ordre habituel : réflexion, critique, décision.

## 1. La promesse

**Réflexion.** Poser n'importe quelle question simple sur ses propres matchs, sans écrire de code, et voir la réponse à chaque modification. Exemple du cahier : « taux de défaite quand Haze est adverse, quand je joue Pocket, sur les 100 derniers matchs standard éligibles, durée > 25 min ».

**Critique.** Un constructeur trop libre fabrique des résultats faux sans le dire : petits effectifs, matchs comptés plusieurs fois, conditions qui excluent silencieusement des matchs, comparaisons multiples. Le Lab doit être libre dans les questions et strict dans ce qu'il affiche.

## 2. La requête (QuerySpec)

**Décision.** Un objet versionné, validé par Zod, compilé en SQL **paramétré** sur une liste blanche de champs et d'opérateurs. Aucun texte de l'utilisateur n'entre dans le SQL.

- **Population** : compte, mode (normal par défaut), période (dates) ou N derniers matchs. Toujours victoire ou défaite (les autres résultats n'ont pas de sens dans un taux).
- **Conditions** : héros joué ; héros présent chez les alliés ; héros présent chez les adversaires ; résultat ; durée ; kills, morts, assists ; âmes. Opérateurs : égal, différent, appartient à, entre, supérieur, inférieur. Groupes ET / OU, NON explicite.
- **Mesures** : matchs, victoires, taux de victoire avec intervalle de Wilson à 95 %, K/D/A moyens, KDA agrégé, âmes par minute.
- **Regroupement** : héros joué, héros adverse, héros allié, semaine, tranche de durée, palier de badge. Deux dimensions au plus.

**Critique et conventions écrites.**

- **« N derniers » avant les conditions** (cahier §8.3) : « mes 100 derniers matchs, parmi lesquels ceux contre Haze », et non « mes 100 derniers matchs contre Haze ». La phrase affichée le dit.
- **Conditions sur la composition** : sur un match dont la composition est inconnue, « Haze adverse » n'est ni vrai ni faux. Ces matchs sont **exclus et comptés à part** (« 12 matchs exclus : composition inconnue »), jamais traités comme « Haze absent ».
- **Regrouper par héros adverse ou allié** : un match apparaît une fois par adversaire (6 fois). Chaque ligne reste juste (« contre Haze : 40 matchs »), mais la somme des lignes ne vaut pas le total : c'est écrit sous le tableau, et le total affiché est celui des matchs distincts.
- **Moyenne de ratios ou ratio de sommes.** KDA agrégé = (Σ kills + Σ assists) / max(1, Σ morts) : un match sans mort ne fait pas exploser la moyenne. Âmes par minute = moyenne des valeurs par match : chaque match pèse autant, une partie longue ne domine pas.
- **Intervalle de Wilson** plutôt que l'intervalle normal : juste près de 0 % et 100 % et pour de petits N (formule du cahier §15). Hypothèse d'indépendance écrite : sessions et duos la violent un peu.
- **Comparaisons multiples.** Un regroupement par héros adverse donne 40 taux : par hasard, quelques-uns sortent de l'intervalle. Le Lab ne dit donc jamais « signal ». Il montre l'intervalle, grise les groupes de moins de 10 matchs et renvoie vers la vue Meta pour les écarts testés.

## 3. Exécution et fluidité

**Réflexion.** Budget P03 : résultat en moins de 150 ms sur 1 000 matchs, 400 ms sur 10 000, à chaque modification, sans bouton « Exécuter ».

**Décision.** Le SQL compilé s'exécute dans SQLite côté Rust (hors du fil de l'interface). Chaque requête porte un numéro ; une réponse plus ancienne que la dernière demande est ignorée. Résultats mémorisés par empreinte de la QuerySpec : revenir à une requête déjà vue est immédiat. Index déjà présents : `my_match (account_id, start_time)`, `match_player (hero_id)`.

**Mesure (14/12/2026, 10 000 matchs synthétiques, 120 000 joueurs).** Première version : 8,6 s pour « Haze adverse ». Le plan de SQLite cherchait les matchs par l'index des héros (des milliers de lignes par héros, pour chaque match) au lieu de la clé primaire du match (12 lignes). Écrire `+mp.hero_id` désactive cet index pour cette condition : 21 ms. Les trois requêtes d'un résultat (effectifs, lignes, ensemble) prennent ensuite 80 à 130 ms selon le regroupement, sous le budget de 400 ms. Un test vérifie le plan pour empêcher la régression.

## 4. Lecture du résultat

- Une phrase en langage naturel, générée depuis la QuerySpec, toujours visible au-dessus du résultat.
- Tableau (toujours) et barres horizontales (une dimension) : taux de victoire avec intervalle, ligne de référence au taux de la population entière de la requête.
- Effectifs retenus et exclus par motif.
- Chaque ligne s'ouvre sur la liste exacte de ses matchs dans la vue Matchs (F16) ; retour au Lab sans perdre la requête.

## 5. Étapes

1. QuerySpec, validation et compilation SQL, testées contre une base réelle de test (effectifs, exclusions, doubles comptes).
2. Phrase en langage naturel (FR et EN).
3. Interface : panneau de conditions, tableau, barres.
4. Drilldown vers la vue Matchs.
5. Requêtes nommées, export et import `.lockiq` (F15), comparaison de deux cohortes (F17).
