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

## 6. Étape 5 : requêtes nommées, fichier `.lockiq`, comparaison de cohortes

Date : 15/12/2026. Exigences F15 et F17, sécurité §15.2, recette T07.

### 6.1 Requêtes nommées (F15)

**Réflexion.** Une bonne question se repose chaque semaine : la retrouver d'un clic, sans la reconstruire.

**Critique.**

- Une requête contient l'identifiant du compte. Recharger la requête d'un profil sur un autre mélangerait les profils (T09 : « pas de mélange »).
- Une requête enregistrée par une version future de l'appli, ou abîmée, ne doit ni planter la vue ni disparaître en silence.
- Deux requêtes du même nom deviennent impossibles à distinguer.

**Décision.**

- Table `saved_query` : identifiant, compte (clé étrangère, supprimée avec le profil), nom, QuerySpec en JSON, version de méthode, dates de création et de modification. Unicité sur (compte, nom) : enregistrer sous un nom existant **remplace** la requête, et le bouton le dit (« Remplacer »).
- La liste ne montre que les requêtes du profil courant. Au chargement, le compte de la QuerySpec est toujours remplacé par le compte courant.
- Chaque requête est revalidée par Zod à la lecture. Une requête illisible reste listée, marquée « illisible », et ne peut qu'être supprimée.
- Nom : 1 à 80 caractères, espaces de bord retirés, caractères de contrôle refusés.
- Suppression sans boîte de dialogue : le bouton devient « Confirmer la suppression » pendant quelques secondes.

### 6.2 Fichier `.lockiq` (F15, §15.2, T07)

**Réflexion.** Partager une analyse, c'est partager la question, pas les données : l'autre personne l'applique à ses propres matchs.

**Critique.**

- Le fichier vient de quelqu'un d'autre : c'est une entrée hostile. Taille, profondeur, champs inconnus et valeurs hors domaine doivent être refusés avant tout usage.
- Le fichier ne doit contenir ni Steam ID ni identifiant de compte (cahier : « aucun Steam ID dans un lien », « jamais l'historique brut »), ni résultat.
- Le téléchargement par lien (`<a download>`) se comporte différemment selon WebView2 et WebKitGTK. Une commande « écrire ce fichier à ce chemin » appelable depuis la webview permettrait d'écrire n'importe où.
- Les numéros de héros d'un autre joueur peuvent ne plus exister après une mise à jour du jeu.

**Décision.**

- Contenu : `{ "format": "lockiq", "formatVersion": 1, "kind": "query", "name", "methodVersion": "m1", "spec" }`, où `spec` est la QuerySpec **sans** `accountId`. JSON indenté, lisible.
- Validation : 64 Kio au plus (vérifié côté Rust avant lecture, puis côté TS), `JSON.parse`, puis schéma Zod **strict à tous les niveaux** (tout champ inconnu est refusé, T07). Les limites de la QuerySpec s'appliquent (profondeur 4, 32 conditions). Le message d'erreur dit ce qui ne va pas, sans afficher le contenu du fichier.
- Un héros inconnu n'invalide pas le fichier : il est affiché « héros inconnu (n° 123) » dans la phrase, pour que l'utilisateur voie la condition au lieu de la perdre.
- À l'import, la requête est enregistrée pour le profil courant. Si le nom existe déjà, un suffixe « (2) », « (3) »… est ajouté : un import n'écrase jamais rien.
- Fichiers : la boîte de dialogue native est ouverte **par le côté Rust** (`tauri-plugin-dialog`, API Rust seulement). La webview envoie un contenu et reçoit un contenu, jamais un chemin. Aucune permission JS de fichier ni de dialogue n'est ajoutée. Écriture atomique : fichier `.tmp` à côté, puis renommage.

### 6.3 Export CSV (cahier §8.1 « Sorties », §15.2)

**Critique.** Un CSV ouvert dans un tableur peut exécuter une formule glissée dans un texte (`=`, `+`, `-`, `@`). Un CSV sans sa définition ne permet pas de savoir ce qu'il mesure. Excel en français attend le point-virgule, mais d'autres outils attendent la virgule.

**Décision.**

- Format RFC 4180 (virgule, point décimal, UTF-8 avec BOM pour qu'Excel lise les accents). C'est l'export pour recalculer, pas pour présenter.
- En-tête de lignes commençant par `#` : phrase de la requête, effectifs (population, exclus, retenus), version de méthode, date d'export. pandas et R les ignorent avec `comment='#'`.
- Une ligne par groupe : clés lisibles, matchs, victoires, taux, bornes de Wilson, K/D/A moyens, KDA agrégé, âmes par minute. Mêmes effectifs que le tableau et le drilldown (recette §8).
- Toute cellule texte qui commence par `=`, `+`, `-`, `@`, tabulation ou retour chariot est préfixée par une apostrophe.

### 6.4 Comparer deux cohortes (F17)

**Réflexion.** « Avant et après le patch », « Pocket contre Haze » : deux questions, une différence.

**Critique.**

- Un match présent dans les deux cohortes rend les deux taux corrélés. L'intervalle de Newcombe suppose deux échantillons indépendants : avec un recouvrement, l'écart affiché et son intervalle seraient faux. C'est précisément ce que F17 interdit.
- Même disjointes, deux cohortes du même joueur ne sont pas parfaitement indépendantes (forme du moment, sessions). C'est la même hypothèse que pour Wilson, écrite au même endroit.
- Comparer deux tableaux regroupés (2 × 40 lignes) multiplie les comparaisons : des écarts sortiraient par hasard.
- Deux cohortes peuvent avoir des couvertures différentes (compositions manquantes d'un côté seulement).

**Décision.**

- Cohorte B = une seconde QuerySpec du même profil. En mode comparaison, le constructeur édite A ou B (onglets) ; B démarre comme copie de A. Une requête enregistrée peut être chargée dans l'une ou l'autre.
- La comparaison porte sur l'ensemble de chaque cohorte. Les regroupements sont ignorés en mode comparaison, et c'est écrit.
- Chaque cohorte affiche séparément population, exclus, retenus, taux avec Wilson, K/D/A, KDA, âmes par minute.
- Le recouvrement est calculé exactement (matchs communs). S'il est nul : écart de taux de victoire en points avec intervalle de Newcombe hybride score (docs/01 §3). S'il ne l'est pas : « N matchs dans les deux cohortes », pas d'écart ni d'intervalle.
- Aucun mot « significatif » : l'intervalle seul, comme ailleurs dans le Lab.
- Vérification : l'exemple de docs/01 §3 (18/25 contre 28/75) doit donner 34,7 points, IC [12,1 ; 51,7].

### 6.5 Ordre de réalisation

1. Table `saved_query` et migration, fonctions de lecture et d'écriture, tests.
2. Format `.lockiq` (sérialisation, validation stricte, aller-retour identique), CSV, commandes Rust de dialogue, tests.
3. Newcombe et comparaison (recouvrement), tests.
4. Interface, puis vérification dans l'appli réelle sous Linux.
