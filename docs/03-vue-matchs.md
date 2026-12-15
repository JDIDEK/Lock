# Vue Matchs : cadrage

Date : 14/12/2026. Cahier v2, F06 et §5.3 : « liste virtualisée, filtres partagés, détail du match dans le tiroir (participants, héros, résultat, données disponibles) ». Même ordre que pour la vue Meta : réflexion, critique, décision.

## 1. Ce que la vue doit permettre

**Réflexion.** Retrouver un match (« la partie d'hier soir en Haze »), vérifier ce que l'appli sait de lui, et servir de cible au drilldown : un chiffre de la vue Meta ou du Lab doit pouvoir s'ouvrir sur la liste exacte des matchs qui le composent (cahier F16). La vue Matchs est donc d'abord un outil de vérification, pas un tableau de bord.

**Décision.** Une ligne par match : date et heure, héros joué, résultat, K/D/A, net worth, durée, badge moyen du match, données disponibles. Un clic ou Entrée ouvre le détail dans un tiroir latéral sans quitter la liste.

## 2. Volume et fluidité

**Réflexion.** Budget P04 : 10 000 lignes défilées à 60 images/s ; P02 : vue affichée en moins de 100 ms.

**Critique.**

- Rendre 10 000 lignes de tableau dans le DOM coûte plusieurs centaines de millisecondes et beaucoup de mémoire : P02 est perdu. `content-visibility: auto` réduit la peinture, pas la création des nœuds : insuffisant.
- Le cahier citait TanStack Virtual. Mais avec une hauteur de ligne fixe (le cas ici : une ligne de texte tabulaire), le calcul tient en quelques lignes : premier index = défilement / hauteur, puis les lignes visibles plus une marge. Une dépendance pour ça ne se justifie pas.
- Une liste virtualisée casse la lecture par lecteur d'écran si elle n'annonce pas sa taille réelle. Le motif ARIA prévu pour ça existe : `aria-rowcount` sur le tableau, `aria-rowindex` sur chaque ligne rendue.

**Décision.** Virtualisation maison à hauteur fixe (36 px), 10 lignes de marge de chaque côté, avec `aria-rowcount` / `aria-rowindex`. Navigation au clavier : flèches haut et bas d'une ligne à l'autre (la ligne cible est rendue puis reçoit le focus), Début et Fin, Entrée pour ouvrir.

## 3. Lecture des données et filtres

**Réflexion.** Le cahier veut une barre de filtres partagée entre les vues (mode, période, héros joué, rang) et un changement de filtre affiché en moins de 150 ms (P03).

**Critique.** Requêter SQLite à chaque changement de filtre passe par le pont Rust (sérialisation JSON) : quelques dizaines de ms par aller-retour. Les matchs d'un joueur tiennent en mémoire sans effort (10 000 lignes de 12 champs ≈ 1 Mo). Filtrer un tableau en mémoire prend moins d'une milliseconde.

**Décision.** Une seule lecture de mes matchs (jointure `my_match` × `match`) par version des données, puis filtres en mémoire. Filtres de cette version : héros joué, résultat (victoires, défaites, autres), mode (normal par défaut, comme partout). La barre de filtres partagée entre vues viendra avec le Lab, qui en a besoin pour sa population : la construire avant serait la deviner.

## 4. Le tiroir de détail

**Réflexion.** Ce qu'on sait d'un match dépend des passes d'import : historique seul, composition des 12 joueurs, bans, objets, détail (morts).

**Critique.** Afficher des zéros là où on ne sait rien serait faux. Le schéma distingue déjà « inconnu » (`null`, ou indicateurs `hasPlayers`, `bansKnown`, `hasDetail`).

**Décision.**

- En-tête : héros, résultat (avec « résultat recalculé » quand il est dérivé), date, durée, mode, badges moyens des deux équipes.
- Les deux équipes, mon équipe d'abord : héros, K/D/A, net worth, last hits, niveau ; ma ligne marquée.
- Bans s'ils sont connus, sinon « bans inconnus pour ce match ».
- Données disponibles en clair : composition, bans, objets, détail.
- Tiroir non modal : la liste reste utilisable, Échap ferme le tiroir et rend le focus à la ligne d'origine.

## 5. Hors périmètre de cette version

Objets achetés et chronologie (noms des objets à charger depuis les assets : lot Items), morts détaillées, pseudos des autres joueurs (non stockés), barre de filtres partagée (avec le Lab).
