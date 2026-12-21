# 13. Évolution majeure (décembre 2026)

Document de suivi. Il dit ce qui a été trouvé, ce qui a été décidé et pourquoi, comment chaque chiffre est calculé, ce qui a été vérifié et ce qui ne l'a pas été. Point de départ : v0.2.0 (`ff0e1b5`). Branche locale : rien n’est poussé ni publié.

## 1. Constats de départ

Audit du code, de la base et de l'interface, puis passage sur un vrai compte public (434 matchs, 77 sessions).

**Exactitude**

| Constat | Effet | État |
|---|---|---|
| Le test des signes des Repères traite chaque match comme indépendant, alors que les matchs d'une même session se ressemblent | Jusqu'à 16 % de faux signaux par statistique en simulation, là où le seuil en promet 10 au plus | Corrigé, §3.2 |
| Une référence du mois en cours, mise en cache, n'était plus jamais relue | Percentiles calculés sur un début de mois incomplet | Corrigé |
| Le compte de démonstration portait l'identifiant d'un vrai joueur Steam et appelait l'API | Données d'un inconnu mêlées à la démo | Corrigé, démo isolée et hors ligne |
| Les références de la démo s'écrivaient dans le même cache que les vraies | Un essai de la démo faussait ensuite le vrai profil | Corrigé |
| Les périodes différaient d'une vue à l'autre | Deux taux de victoire différents pour « les mêmes » matchs | Corrigé, §4 |
| Dégâts aux neutres et soins colorés en bon ou mauvais | Un style de jeu jugé comme une faute | Corrigé, jamais jugés |
| Les pouvoirs des héros arrivent dans la liste des achats | « Objet 512733154, acheté dans 100 % des matchs » | Corrigé, filtre par le catalogue de la boutique |

**Fonctionnement.** Références chargées une par une, toutes perdues si l'une échouait. Erreurs avalées sans rien afficher. Échec de la base locale invisible. Images cassées hors ligne. Requêtes enregistrées de la démo illisibles. Retour arrière qui perdait les filtres.

**Interface.** Tout avait le même poids : pas de réponse visible à « est-ce que je progresse ? ». Libellés de 11 px en capitales. Rien sur les sessions, la progression, les objets, ni sur ce qu'il faudrait travailler. Le tiroir d'un match montrait des chiffres sans les situer.

**Code.** `App`, la Vue d'ensemble et le dossier de héros concentraient trop de rôles. Tout l'historique, compositions comprises, était relu au lancement.

## 2. Interface

Choix de la direction, comparaison des trois compositions et système graphique : [ADR 0009](adr/0009-direction-briefing.md).

| Vue | Question | Raccourci |
|---|---|---|
| Vue d'ensemble | Où j'en suis, en une phrase ? | Ctrl+1 |
| Coach | Que travailler en priorité ? | Ctrl+2 |
| Progression | Est-ce que mon jeu change ? | Ctrl+3 |
| Sessions | Comment se passent mes soirées ? | Ctrl+4 |
| Matchs, et le compte rendu | Que s'est-il passé dans ce match ? | Ctrl+5 |
| Héros | Que vaut mon jeu avec ce héros ? | Ctrl+6 |
| Repères | Où me situer, statistique par statistique ? | Ctrl+7 |
| Meta | Contre qui, avec qui ? | Ctrl+8 |
| Objets | Qu'est-ce que j'achète, et quand ? | Ctrl+9 |
| Data Lab | Ma propre question | Ctrl+0 |

**États.** Ils ne se confondent jamais : en cours (squelette à la taille du contenu), aucun match sur la période, effectif insuffisant (avec le minimum attendu), résultat partiel (avec la part connue), rien de net (dit comme un résultat), hors ligne, erreur de l'API, échec de la base locale.

**Niveaux de preuve.** Le vocabulaire est fixe :

| Niveau | À l'écran | Condition |
|---|---|---|
| Fait observé | un chiffre, sans adjectif | lu dans les matchs |
| Tendance descriptive | gris, « rien de net » | mesurée, non concluante |
| Signal statistique | couleur, flèche et mot | tous les seuils du §3 atteints |
| Hypothèse | « à surveiller » dans le Coach | écart visible, preuve insuffisante |
| Piste | « à regarder » dans le Coach | une question à se poser devant ses matchs, jamais une cause |

## 3. Méthode m3 et analyses

Version `m3`. Les fichiers `.lockiq` m1 et m2 restent lisibles, et la QuerySpec v1 n'a pas changé.

### 3.1 L'unité : le percentile d'un match

Chaque statistique d'un match est placée parmi celles des joueurs du **même héros, du même palier de rang et du même mois**, à partir de neuf quantiles fournis par l'API (interpolation linéaire, bornée entre 1 et 99 à l'affichage). Monter de rang ou changer de héros ne crée donc pas, seul, une baisse. Pour les morts, le percentile est retourné : à droite veut toujours dire mieux.

Cinq facettes, chacune étant la moyenne de ses statistiques :

| Facette | Statistiques |
|---|---|
| Économie | âmes par minute, last hits, denies |
| Combat | dégâts aux héros par minute, kills, assistances |
| Survie | morts |
| Objectifs | dégâts aux objectifs par minute |
| Visée | précision, tirs critiques |

Le KDA est affiché mais jamais compté dans une facette : il répète trois statistiques. Dégâts aux neutres et soins sont affichés sans jugement. Une facette dont une statistique manque est absente, jamais moyennée à moitié. « Jeu » désigne la moyenne des cinq facettes ; elle sert à comparer mes matchs entre eux, pas à noter un joueur.

### 3.2 Les matchs d'une session se ressemblent

Sur le compte réel, la corrélation entre matchs d'une même session va de 0 à 0,25 selon la statistique, pour 5,6 matchs par session en moyenne. Les ignorer rend les intervalles trop étroits. Depuis m3, les intervalles des moyennes sont calculés **par session** (variance par grappe, loi de Student sur le nombre de sessions).

Simulation à graine fixe, sur des joueurs exactement moyens (`src/benchmarks/false-alarms.test.ts`) :

| Matchs | Corrélation | Test des signes seul | m2 : test et 10 points | m3 : m2 et intervalle par session hors de 50 |
|---|---|---|---|---|
| 20 | 0 | 4,4 % | 4,0 % | 1,7 % |
| 20 | 0,10 | 7,3 % | 7,0 % | 3,0 % |
| 20 | 0,25 | 14,2 % | 13,8 % | 5,3 % |
| 60 | 0,10 | 14,1 % | 9,1 % | 3,6 % |
| 60 | 0,25 | 21,8 % | 15,9 % | 5,3 % |
| 150 | 0,10 | 14,7 % | 3,4 % | 2,1 % |
| 150 | 0,25 | 22,7 % | 7,2 % | 4,0 % |

2 000 joueurs simulés par ligne, seuil 0,10, sans la correction pour tests multiples, qui réduit encore ces taux dans l'appli. Le coût en puissance est modéré : un joueur réellement au 70e percentile est reconnu en 60 matchs dans 82 % des cas, contre 90 % avant. Pour les tendances, un changement de 20 points entre 30 et 30 matchs est vu trois fois sur quatre (`src/stats/cluster.test.ts`) : un quart reste donc « rien de net », d'où le choix de ne jamais écrire « pas de changement ».

### 3.3 Les verdicts

Tous les tests d'un même écran sont corrigés ensemble (Benjamini et Hochberg).

| Où | Comparaison | Effectif minimal | Écart minimal | Seuil |
|---|---|---|---|---|
| Repères | médiane contre 50 | 10 matchs | 10 points | q < 0,10 et intervalle par session hors de 50 |
| Progression | période contre période | 8 matchs et 3 sessions de chaque côté | 5 points | q < 0,10 |
| Progression, « stable » | intervalle entier dans ± 10 points | idem | | équivalence |
| Coach | médiane contre 50 | 10 matchs et 5 sessions | 10 points | q < 0,10, sur le plus sévère de deux tests |
| Meta | écart en log-cotes, à mon niveau habituel | 10 matchs | 5 points | q < 0,10 |
| Objets | mes résultats contre ceux des autres acheteurs, 100 matchs de référence au moins | 10 matchs | 5 points | q < 0,10 |
| Lab | taux (Wilson), écart (Newcombe) | aucun, « faible effectif » écrit | | intervalle à 95 % |

« Stable » et « rien de net » sont deux réponses différentes : la première dit que le changement éventuel est petit, la seconde qu'on ne sait pas.

### 3.4 Progression

Comparaisons au choix : 10 ou 30 derniers matchs contre les précédents ; 7, 30 ou 90 derniers jours contre les précédents ; de part et d'autre du dernier gros patch. L'écart est décomposé (Kitagawa, 1955) entre ce qui a changé **à héros constant** et ce qui vient d'avoir **joué d'autres héros**. Les résultats de la même période sont montrés à côté, avec leur propre intervalle : gagner plus et jouer mieux sont deux questions.

- **Régularité** : étendue de la moitié centrale des matchs ; changement testé à la façon de Brown et Forsythe (1974).
- **Match atypique** : plus de 2,5 écarts robustes (médiane et MAD) de l'habitude, dans un sens ou dans l'autre.

### 3.5 Coach

Tout est local, sans service d'IA. Il part des tests ci-dessus et montre **au plus trois** priorités : faiblesse face aux pairs, facette en baisse, adversaire contre qui les résultats sont nettement sous le niveau habituel. Chacune affiche l'observation, la référence, l'effectif, l'intervalle, une piste et les matchs concernés.

- L'ordre suit la borne prudente de l'écart, pondérée par la part des matchs concernés : un défaut léger mais constant passe avant un défaut marqué sur un héros rare.
- Une seule conclusion par facette, pour ne pas répéter trois fois la même chose.
- Un défaut dont la facette progresse déjà nettement le dit, passe après les autres et ne fait pas la phrase d'accueil.
- Quand rien n'est solide, il le dit et liste ce qui reste à confirmer.
- **Suivi** : on peut prendre une priorité pour objectif. Le point de départ (30 matchs) est figé à la création ; rien n'est conclu avant 10 matchs.

Limite connue : les écarts de percentile et les écarts de taux de victoire ne sont pas dans la même unité. L'ordre entre une faiblesse de jeu et un adversaire est donc indicatif.

### 3.6 Débrief d'un match

Le match est placé parmi **mes 50 précédents** (10 au moins). Il sépare le résultat du jeu individuel, puis cite les statistiques à 15 points ou plus de mon habitude, dans les deux sens. Le déroulé montre l'avance d'âmes, le plus grand renversement, le dernier changement de tête, les objectifs et les morts. Aucune note de match.

### 3.7 Sessions

Une session s'arrête quand la pause dépasse 60 minutes (réglable : 30, 60, 120, 180). La statistique par grappe et le Lab gardent toujours 60, pour qu'un réglage d'affichage ne change pas un signal.

« Est-ce que je joue moins bien après une défaite ? » se teste en mélangeant 2 000 fois l'ordre des résultats **dans** chaque session. Comparer les taux bruts trompe : les mauvaises soirées fournissent surtout des « après défaite », et une suite courte biaise les taux (Miller et Sanjurjo, 2018). Sur le compte réel : écart observé −0,8 point, attendu par hasard −2,9, p = 0,64, donc rien. L'écran ne parle ni de fatigue ni de psychologie.

### 3.8 Objets

Le taux de victoire « avec cet objet » n'est jamais comparé au taux « sans » : les objets chers s'achètent dans les matchs déjà engagés. Il est comparé à celui **des autres joueurs du même héros et du même niveau qui achètent le même objet**, où ce biais existe aussi. Trois lectures : ce que j'achète et à quelle fréquence, à quel moment, et ce que les autres achètent souvent et moi presque jamais (20 points d'écart au moins). C'est une association ; l'écran ne recommande pas d'achat.

## 4. Architecture et données locales

- **Une seule période** pour toutes les vues (7, 30, 90 jours, dernier gros patch, tout), mémorisée. Les calculs avec référence s'arrêtent à 180 jours, et l'écran le dit.
- **Une seule définition par statistique** (`src/benchmarks/metrics.ts`), utilisée par toutes les vues.
- **Calculs hors de l'interface** (`src/analysis/`, `src/builds/`, `src/timeline/`), testables sans navigateur. Les vues sont séparées et chargées à la demande.
- **Migration 0003**, additive : `match_timeline` (≈ 5 Ko par match, tirés d'un détail de ≈ 1 Mo) et les objectifs du Coach. Un test Rust migre une base v0.2.0 remplie et vérifie que rien n'est perdu ; la copie de sauvegarde avant migration est conservée.
- **Démarrage** : références lues en une requête, compositions et achats lus quand une vue en a besoin, historique lu par pages de 2 000.
- **Banc navigateur** (`pnpm dev:web`) : la vraie application dans un navigateur, sur `node:sqlite` et les vraies migrations. C'est ce qui rend possibles les parcours automatiques.

## 5. Objets et historique

L'historique est groupé par jour et par session, et reste fluide à 10 000 matchs (seules les lignes visibles existent). Le compte rendu s'ouvre à côté de la liste, avec cinq onglets : débrief, équipes, économie, objets, morts. Flèches et boutons passent d'un match à l'autre. Tout chiffre de l'application qui résume des matchs ouvre leur liste.

## 6. Données disponibles

| Donnée | État | Usage |
|---|---|---|
| Historique, résultat, K/D/A, âmes, last hits, denies, durée | importée | partout |
| Compositions des deux équipes | importée | Meta, Lab, compte rendu |
| Dégâts, soins, tirs, critiques | importée avec le détail du match | Repères, facettes |
| Relevés par joueur au fil du match, objectifs, mid-boss | importée, réduite à ≈ 5 Ko | compte rendu, économie |
| Achats et instants d'achat | importée | Objets, compte rendu |
| Morts (instant, position, adversaire) | importée | compte rendu |
| Rang et points de rang | importée | courbe de rang |
| Quantiles par héros, palier et mois | gratuite, à la demande, en cache | Repères, facettes, Coach |
| Taux par adversaire, par allié, par objet | gratuite, à la demande, en cache | Meta, Objets |
| Bans | conditionnelle : environ 39 % des matchs | montrés dans le compte rendu, jamais analysés |
| Sessions, séries, régularité, conversion d'avance | calculée ici | Sessions, Lab |
| Contributions relatives à l'équipe | calculable, équipe comprise dans le détail | compte rendu |
| Positions continues, visée tir par tir, replays | trop coûteuse (fichiers de replay entiers) | écartée |
| MMR chiffré | indisponible | jamais estimé |
| Rang moyen de chaque équipe | importée | compte rendu |
| Rang de chaque adversaire au moment du match | non importée : une requête par joueur | écartée |

## 7. Références étudiées

Étude de principes, aucune interface reprise. Une partie des sites refuse les navigateurs automatisés ; ils sont listés tels quels.

- **Consultés** : Blitz, OpenDota, Leetify, Deadlock API, Linear, Raycast. Statlocker et Grafana seulement en partie (écran de chargement).
- **Inaccessibles d'ici** (protection anti-robots) : Mobalytics, FACEIT, STRATZ, U.GG, DPM, OP.GG, Tracker Network, DeadlockLabs. Rien n'en est affirmé ici. DPM avait été étudié plus tôt par ses images publiques (docs/08).

| Principe retenu | Vu chez | Traduction dans LockIQ |
|---|---|---|
| Situer un chiffre parmi des joueurs comparables | OpenDota, Leetify | Le rail de percentile, unique dans toute l'appli |
| Dire quoi regarder ensuite | Leetify, Blitz | Coach, trois priorités au plus, avec leur preuve |
| La hiérarchie vient du texte et de l'espace | Linear | Filets et titres, pas de boîtes |
| Tout au clavier, vite | Raycast, Linear | Palette Ctrl+K, dix raccourcis, navigation au clavier dans les listes |

Ce que LockIQ fait et que les outils consultés ne montrent pas, pour ce que nous avons pu voir : l'incertitude à côté de chaque verdict, la part due au choix des héros, et le droit de répondre « rien de net ».

## 8. Data Lab

Dix questions prêtes, qui ouvrent chacune une requête ordinaire, modifiable et enregistrable : elles n'ont aucun calcul à elles. Le constructeur se lit comme une phrase. Comparaison de deux groupes, graphique, liste des matchs, enregistrement, `.lockiq` et CSV sont conservés. Une question impossible avec les données présentes n'est pas proposée.

## 9. Priorités

| Priorité | Contenu | État |
|---|---|---|
| P0 | Exactitude (§1), préservation des données, migration testée, retour hors ligne | Terminé |
| P1 | Direction graphique, Vue d'ensemble, périodes cohérentes, Progression, Coach, compte rendu | Terminé |
| P2 | Dossier de héros, Sessions, démarrage, questions prêtes du Lab | Terminé |
| P3 | Objets, premier lancement | Terminé |

**Suite proposée, dans l'ordre**

1. Essai sur le PC Windows de josselin : seule plateforme non lancée ici.
2. Retour de quelques joueurs réels sur la phrase d'accueil et les priorités du Coach.
3. Références par quantiles plus serrés si l'API les propose : les extrêmes sont aujourd'hui bornés à P1 et P99.
4. Comparer l'ordre et l'instant des achats, pas seulement leur fréquence.
5. Suivi d'un objectif sur un héros précis depuis son dossier.

## 10. Performances

Chromium sans affichage, build de production, API et images bloquées, médiane de 5 lancements, même machine et même règle de mesure pour les deux versions (`dev/bench.cjs`). « Prêt » = dernier changement visible de la vue. La variation d'un lancement à l'autre atteint plusieurs dizaines de millisecondes : les écarts sous 100 ms ne veulent rien dire.

| Matchs | Prêt, v0.2.0 | Prêt, maintenant | Requêtes, avant | après | Mémoire JS, avant | après |
|---|---|---|---|---|---|---|
| 0 | 199 ms | 188 ms | 35 | 28 | 3,7 Mo | 3,9 Mo |
| 10 | 339 ms | 309 ms | 49 | 30 | 4,4 Mo | 4,8 Mo |
| 100 | 392 ms | 400 ms | 69 | 30 | 4,8 Mo | 5,4 Mo |
| 1 000 | 491 ms | 437 ms | 76 | 30 | 6,0 Mo | 6,3 Mo |
| 5 000 | 1 069 ms | 521 ms | 78 | 37 | 10,5 Mo | 8,8 Mo |
| 10 000 | 1 139 ms | 621 ms | 88 | 40 | 16,2 Mo | 11,9 Mo |

Le nouveau tableau de bord calcule bien plus que l'ancien (facettes, tendances, Coach) : le gain n'apparaît donc qu'aux grands historiques.

- **Retour à la Vue d'ensemble** à 10 000 matchs : 265 ms avant, environ 50 ms maintenant (médiane de 3).
- **Défilement de 10 000 matchs** : 300 images, médiane 16,7 ms, 95e centile 16,8 ms, 3 images au-delà de 33 ms ; 37 lignes dans la page.
- **Ouverture des vues à 10 000 matchs** : de 14 à 110 ms pour sept vues sur neuf ; Matchs 195 ms et Héros 295 ms, au-dessus de l'objectif de 100 ms (médiane de 3).
- **Décalage de mise en page** au lancement : de 0,06 à 0,11 avant, 0,001 maintenant.
- **Paquet JS** du démarrage : 702 ko avant, environ 625 ko maintenant ; les autres vues pèsent 7 à 40 ko chacune, chargées à la demande.

Ces mesures viennent de Chromium. L'application livrée utilise WebKitGTK ou WebView2, et n'a pas été chronométrée.

## 11. Vérifications

| Contrôle | Résultat |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `pnpm build` | Réussis |
| `pnpm test` | 342 tests réussis |
| `pnpm e2e` | 24 réussis : navigation, retour arrière, hors ligne, erreurs de l'API et de la base, changement de profil, WCAG 2.2 A et AA (axe) sur toutes les vues, défilement horizontal, images de référence |
| `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test` | Réussis, 20 tests, dont la migration d'une base v0.2.0 |
| Paquet `.deb` | Construit |
| Application réelle sous Linux (Xvfb) | Lancée, mode démo chargé, les dix vues et un compte rendu ouverts et regardés |
| Vrai compte public, 434 matchs | Importé, toutes les vues regardées |
| Tailles | 1280 × 720, 1366 × 768, 1440 × 900, 1920 × 1080, 2560 × 1440, et l'équivalent de 125 % et 150 % |
| Windows, installeur `.exe`, macOS | **Non lancés** : pas de machine Windows ici, la CI le fera au premier envoi |
| AppImage | **Non construite** ici |
| Lecteur d'écran (NVDA, Orca) | **Non essayé** : seuls le clavier et les règles automatiques ont été vérifiés |
| Nouvelle tâche `e2e` de la CI | **Jamais exécutée** sur GitHub, rien n'étant poussé |

## 12. Limites

- Une référence compare à des joueurs du même héros, palier et mois. Elle ne corrige ni la durée du match, ni l'équipe, ni l'adversaire.
- Les percentiles viennent de neuf quantiles : ils sont interpolés, donc approximatifs entre deux.
- Avec peu de sessions, l'intervalle par session est large et beaucoup de réponses seront « rien de net ». C'est voulu.
- Une piste du Coach est un point à regarder, écrit à l'avance pour chaque statistique. Elle ne connaît pas la cause.
- L'intervalle de l'écart de taux de victoire (Newcombe) traite les matchs comme indépendants.
- Les achats ne connaissent que le premier achat de chaque objet.
- Au premier import, le Coach attend le détail des matchs : compter quelques minutes selon l'historique et la disponibilité de l'API.
