# ADR 0004 : lot L2, import et stockage local

Statut : accepté (08/12/2026), implémenté dans le lot L2. S'appuie sur les mesures de `docs/00-spike-api.md` et l'ADR 0003.

## Contexte

L2 doit transformer les réponses de l'API en données fiables sur le disque : rien de perdu, rien d'inventé, rien de corrompu, et une interface qui reste fluide pendant l'import (budgets P01 à P07 du cahier). Quatre questions : où vit la base, d'où partent les requêtes, où se fait le travail lourd, et à quoi ressemble le schéma.

## 1. Accès à SQLite

**Options.**

1. `tauri-plugin-sql` (officiel) + Drizzle en mode `sqlite-proxy`.
2. Commandes Rust maison avec `rusqlite` (SQLite embarqué) sur **une seule connexion**, + Drizzle `sqlite-proxy`.
3. SQLite en WebAssembly dans la webview (wa-sqlite, OPFS).

**Critique.**

- Option 1 : vérifié dans le code source de la dernière version (2.7.0, 30/11/2026), le plugin ouvre un pool `sqlx` et chaque appel `execute` prend une connexion quelconque dans ce pool. Un `BEGIN` puis des `INSERT` puis un `COMMIT` envoyés en trois appels peuvent partir sur trois connexions différentes : la transaction n'en est pas une. Le plugin n'expose aucune API de transaction. Pour un import qui doit être tout ou rien, c'est rédhibitoire.
- Option 3 : persistance OPFS moins éprouvée dans WebView2/WebKitGTK, base inaccessible aux outils externes, sauvegarde plus compliquée.
- Option 2 : environ 100 lignes de Rust (ouvrir la base, `query`, `batch` dans une transaction, migrations). C'est du Rust en plus, alors que l'ADR 0001 veut le limiter ; mais c'est la seule option qui garantit l'atomicité, et le code est simple et testable.

**Décision.** Option 2. Une connexion unique protégée par un verrou, mode WAL, `foreign_keys = ON`, `synchronous = NORMAL`. Deux commandes : `db_query(sql, params)` et `db_batch([...])`, la seconde dans une transaction qui annule tout à la première erreur. Drizzle reste côté TypeScript pour le schéma typé et la génération des migrations (`drizzle-kit`) ; les migrations sont appliquées au démarrage, dans une transaction, avec sauvegarde du fichier avant toute migration.

## 2. D'où partent les requêtes

**Constat du spike** : l'API répond `access-control-allow-origin: *` et `access-control-expose-headers: *`. Le `fetch` de la webview fonctionne donc, et `Retry-After` est lisible.

**Critique.** Le cahier prévoyait des appels natifs pour éviter le CORS. Ce n'est plus nécessaire, et `fetch` dans la webview évite une dépendance (`tauri-plugin-http`) et un aller-retour IPC par requête. Risque : l'API retire un jour le CORS ouvert. Le plugin HTTP expose la même signature que `fetch`, le changement serait local à un seul module.

**Décision.** `fetch` natif de la webview, isolé dans un module `api/client.ts`. La CSP ajoute `connect-src https://api.deadlock-api.com` et `img-src https://assets-bucket.deadlock-api.com`.

## 3. Où se fait le travail lourd

Un détail de match pèse environ 1 Mo de JSON. Mesuré sur une réponse réelle de 1,3 Mo (Node, 20 essais) : 6,5 ms en médiane et jusqu'à 11 ms pour le seul `JSON.parse`, avant validation. Avec la validation, on dépasse le budget de 16 ms par image si c'est fait sur le fil principal, et la passe 3 en enchaîne 8 par seconde.

**Décision.** Tout le moteur d'import (file, téléchargement, décodage, validation, normalisation) tourne dans un **Web Worker**. Le worker n'a pas accès à l'IPC Tauri : ses requêtes SQL passent par un petit pont de messages (`src/db/remote-driver.ts`) et le fil principal se contente de les relayer à `db_query` / `db_batch`. Révision à l'implémentation : la première version prévoyait que le fil principal écrive lui-même les lignes ; le pont garde la même séparation avec un seul chemin d'écriture, testé. Une réponse = une transaction : soit toutes ses lignes sont écrites, soit aucune.

## 4. Validation

**Décision.** Schémas Zod pour chaque réponse, appliqués dans le worker.

- Champ inconnu : ignoré (l'API ajoute des champs à chaque mise à jour du jeu).
- Champ requis absent ou mal typé : l'enregistrement est **rejeté et compté** dans la couverture avec son motif. Jamais de valeur par défaut inventée.
- Normalisation à l'entrée : horodatages en entier Unix UTC (le lot les donne en texte), modes et équipes en entiers, `null` conservé là où il a un sens (badge `null` en non classé, 0 en calibration).
- Tests sur des extraits réels du spike, **anonymisés** (identifiants de compte remplacés), versionnés dans le repo.

## 5. Schéma

Principe : une table par grain d'observation, pas de JSON brut stocké, sauf les statistiques finales dont la liste change avec les patchs.

| Table | Grain | Contenu principal |
|---|---|---|
| `account` | compte suivi | pseudo, avatar, date d'ajout |
| `match` | match | début, durée, mode, équipe gagnante, badges moyens, `not_scored`, `bans_known` |
| `match_player` | joueur × match (12) | slot, équipe, héros, héros avant échange, K/D/A, net worth, voie, abandon |
| `match_ban` | ban × match | héros banni (seulement si `bans_known`) |
| `my_match` | compte × match | résultat, **source du résultat** (`api` ou `derive`), badge, delta de rang, calibration |
| `my_item` | achat | objet, amélioration, temps d'achat et de revente, net worth à l'achat |
| `my_final_stats` | compte × match | JSON des stats finales ; les champs utilisés deviennent des colonnes générées indexées |
| `my_death` | mort (passe 3) | temps, slot du tueur, temps pour tuer, position |
| `ingest_job` | tâche | passe, clé, état, essais, prochaine tentative, dernière erreur |
| `ref_cache` | requête de référence | route, paramètres, date, corps (références de population) |

**Critique.**

- Les tables `my_*` portent `account_id` : plusieurs comptes Steam peuvent être suivis sur le même PC (détection du cahier).
- `bans_known` distingue « aucun ban » de « ban inconnu » : le spike montre que 61 % des matchs n'ont pas l'information.
- `ref_cache` garde le corps brut des références de population parce qu'elles sont petites (moins de 500 Ko) et que la note de méthode exige de pouvoir recalculer un résultat avec la même version de référence.

## 6. Moteur d'import

- **File persistée** (`ingest_job`) : reprise après fermeture, aucune tâche perdue. Toute écriture est idempotente (`INSERT … ON CONFLICT DO UPDATE` sur la clé naturelle).
- **Ordre** : passe 1, puis passe 2 (deux requêtes par tranche de 1 000 matchs, enchaînées tant qu'une tranche revient pleine), puis passe 3 sur les 100 matchs les plus récents, puis le reste en tâche de fond.
- **Mises à jour** : la passe 2 ne redemande que les matchs plus récents que le dernier déjà enrichi (`min_match_id`), le coût mesuré étant proportionnel au nombre de matchs.
- **504 sur un lot** : la tranche est relancée avec une taille divisée par deux (minimum 50), jamais à l'identique.
- **Débit** : passe 3 à 80 requêtes / 10 s au plus. Passe 2 : 2 requêtes simultanées au plus, coût suivi par `X-CH-Read-Compressed-Bytes` sur une fenêtre glissante d'une heure, plafonné à la moitié du budget de l'IP.
- **Erreurs** : 429 et 503 → attendre `Retry-After` (1 s si absent) plus un aléa. Autres 5xx → reprise exponentielle (1, 2, 4, 8, 16 s), 5 essais. 504 → jamais relancé à l'identique : la tranche de la passe 2 est coupée en deux, un détail de match passe en échec. Autres 4xx → échec sans reprise, visible dans la couverture.
- **Couverture** affichée en permanence : matchs reçus, valides, rejetés (par motif), avec composition, avec bans connus, avec détail, et part des résultats dérivés.

## Dépendances ajoutées

| Dépendance | Raison |
|---|---|
| `zod` | Validation des réponses (§4) |
| `drizzle-orm`, `drizzle-kit` (dev) | Schéma typé et migrations générées (§1) |
| `rusqlite` (feature `bundled`) | Connexion unique et transactions réelles (§1) |

TanStack Query reste reporté : les vues lisent la base locale, pas le réseau. On le réévaluera si le cache des requêtes de vue devient un besoin mesuré.

## Découpage en étapes vérifiables

1. Base : commandes Rust, migrations, schéma Drizzle, tests d'atomicité (une erreur au milieu d'un lot ne laisse aucune ligne).
2. Client API et schémas Zod, testés sur les extraits anonymisés.
3. Passes 1 et 2 dans le worker, avec la règle de résultat dérivé testée.
4. File, limiteur de débit et politique d'erreurs, testés avec une fausse API (429, 503, 504).
5. Passe 3 et écran de couverture.

## Révisions à l'implémentation

- Passe 3 : seules mes morts sont extraites. Séries temporelles et matrice de dégâts ne sont pas gardées tant qu'aucune vue ne s'en sert.
- Passe 3 limitée aux 100 matchs les plus récents et à ceux des 90 derniers jours ; au-delà, à la demande (environ 230 Ko par match transférés).
- Saisie du compte : identifiant, lien de profil ou pseudo (recherche `steam-search`, choix dans une liste). La détection automatique des comptes Steam du PC reste à faire.
