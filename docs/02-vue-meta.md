# Vue Meta : du principe au calcul

Date : 08/12/2026. Met en œuvre les §4 à §6 de `docs/01-methodologie-statistique.md` avec les données réelles. Chaque point suit le même ordre : réflexion, critique, décision. Les mesures citées ont été faites le 08/12/2026 sur l'API.

## 1. La question et la population

**Réflexion.** La vue répond à : « contre (ou avec) tel héros, est-ce que je perds plus que ce à quoi je devrais m'attendre ? ». L'unité est le couple (mon match, héros présent). Un match compte pour chacun des 6 adversaires et des 5 alliés.

**Critique.** Les 11 groupes d'un même match ne sont pas indépendants entre eux. Ça ne biaise pas chaque estimation, mais ça corrèle les tests de la famille : la procédure de Benjamini-Hochberg reste valide sous dépendance positive (Benjamini et Yekutieli, 2001), qui est le cas ici puisqu'une défaite compte comme défaite dans tous les groupes du match.

**Décision.** Population par défaut : mode normal, victoire ou défaite (source API ou dérivée), composition connue, badge moyen du match connu, 90 derniers jours. La vue affiche combien de matchs entrent dans la population et pourquoi les autres en sortent.

## 2. La référence de population

**Réflexion.** Pour chaque match i et chaque adversaire H, pᵢ = probabilité qu'un joueur de mon héros perde contre H, à ce niveau et à cette période. Elle vient de `hero-counter-stats` (et `hero-synergy-stats` pour « avec »).

**Critique, mesures à l'appui.**

- **Filtre de voie.** La route filtre par défaut sur les héros *de la même voie* (`same_lane_filter=true`). Ma question porte sur H n'importe où dans l'équipe adverse : la référence doit être prise avec `same_lane_filter=false`, sinon on compare deux populations différentes. Effet mesuré à Eternus (badges 111–116, 30 jours) : effectif médian par paire 37 avec le filtre, 79 sans.
- **Paires rares masquées.** `min_matches` vaut 20 par défaut : les paires rares disparaissent de la réponse, ce qui sélectionne les cellules. On demande `min_matches=1`.
- **Additivité.** Le filtre de badge porte sur le badge moyen du match. Vérifié : la somme des réponses badge par badge (111 à 116) égale exactement la réponse de la bande 111–116 (176 328 paires-matchs dans les deux cas). On peut donc télécharger **badge par badge et par mois**, puis construire n'importe quelle bande localement, sans nouvel appel.
- **Je suis dans la population.** Mes propres matchs font partie de la référence. Au milieu du classement c'est négligeable (milliers de matchs par paire), mais à Eternus, avec 79 matchs par paire, 5 de mes matchs pèsent 6 % de la cellule et tirent l'attendu vers mon propre résultat : l'écart serait sous-estimé. **Correction exacte** : on retire mes matchs de la cellule, nₖ' = nₖ − mₖ et victoires' = victoiresₖ − mes victoiresₖ, calculés depuis la base locale.
- **Effectifs.** Médiane par paire sur 30 jours, sans filtre de voie : 79 à Eternus, 2 701 à Emissary (71–76), 9 341 à Sentinel (41–46).

**Décision.**

- Cellule k = (mon héros, héros H, bande de badges, mois). Bande élargie par pas en rang ordinal (même badge, ± 1 sous-rang, ± 3, ± 1 palier) jusqu'à nₖ' ≥ 100 ; sinon période d'analyse entière ; sinon repli sur le taux de H contre tous les héros, signalé.
- Le seuil passe de 200 (note de méthode) à **100** : l'incertitude de la référence est maintenant comptée dans la variance (terme Σₖ mₖ² p̂ₖ(1−p̂ₖ)/nₖ'), le seuil ne sert plus qu'à garder p̂ₖ assez stable pour l'approximation normale (écart-type ≤ 5 points). Élargir davantage augmenterait le biais (niveaux différents) pour un gain de variance déjà compté.
- **Repli « tous héros » compté en matchs.** Sommer les paires (X, H) sur tous les X compte chaque match 6 fois en « contre » (les 6 adversaires de H) et 5 fois en « avec ». Mesuré le 08/12/2026 (Emissary 4, novembre) : somme des paires = 6,0 × et 5,0 × les matchs de `hero-stats` pour le même héros, exactement. Sans correction, nₖ serait gonflé d'autant (incertitude de la référence sous-estimée) et le retrait de mes matchs serait faux d'un facteur 6. Les totaux sont donc divisés par 6 (ou 5) avant usage.
- Données de référence gardées sous forme compacte (victoires et matchs par paire) dans `ref_cache`, une entrée par (route, mois, badge). Un mois terminé ne change plus ; le mois en cours est rafraîchi une fois par jour au plus.

## 3. L'écart et son incertitude

**Réflexion.** Pour un héros H : N matchs, O défaites observées, E = Σ pᵢ défaites attendues. L'écart en points d = 100·(O − E)/N.

**Décision.** Variance V = Σ pᵢ(1−pᵢ) + Σₖ mₖ² p̂ₖ(1−p̂ₖ)/nₖ' (aléa de mes matchs + incertitude de la référence, par cellule). Erreur type de d : s = 100·√V / N.

## 4. Rétrécissement

**Critique de la note de méthode.** Elle prévoyait un modèle Poisson-Gamma sur O/E. Mais la variance n'est plus poissonnienne : elle contient l'incertitude de la référence. Le modèle naturel est celui de la méta-analyse à effets aléatoires : chaque héros a un écart vrai δ_H ~ Normal(μ, τ²), observé avec une erreur de variance connue s²_H (DerSimonian et Laird, 1986). C'est exactement le cadre d'Efron et Morris (1975).

**Réflexion sur μ.** μ est mon écart général à la population, tous héros confondus. Le matchmaking le pousse vers 0, mais la bande de badge est celle du match, pas la mienne : un joueur en progression peut avoir μ ≠ 0. La question utile est « contre Haze, est-ce *différent de mon niveau habituel* ? ».

**Décision.**

- μ = moyenne des écarts pondérée par l'inverse des variances (estimateur de DerSimonian-Laird), très proche de l'écart global (O − E)/N, affichée dans la page Méthodologie (« niveau général : +1,2 pt »).
- τ² estimé par la méthode des moments de DerSimonian-Laird, tronqué à 0.
- Écart rétréci d̃_H = μ + B_H·(d_H − μ), avec B_H = τ²/(τ² + s²_H). Un héros vu 4 fois est ramené presque entièrement à μ ; un héros vu 60 fois garde son écart.
- Le chiffre principal reste lisible : « Contre Haze : 18 défaites pour 13,0 attendues, sur 25 matchs ». L'écart rétréci sert au classement et à l'étiquette.

## 5. Étiquette « Signal »

**Critique (révélée par la simulation, §6).** La première version exigeait que l'écart *rétréci* dépasse 5 points. Quand un seul héros diffère vraiment, τ² estimé est petit et le rétrécissement écrase justement ce héros : sur 60 simulations d'un écart vrai de +19 points vu 130 fois, il n'était signalé que 17 fois sur 100. Le contrôle des fausses découvertes est déjà assuré par Benjamini-Hochberg ; exiger en plus le rétrécissement pénalisait deux fois.

**Décision.** z_H = (d_H − μ)/s_H, p-valeur bilatérale, q-valeurs de Benjamini-Hochberg sur la famille affichée (une relation à la fois : contre, puis avec). « Signal » si q < 0,10, |d_H − μ| ≥ 5 points et N ≥ 10 (en dessous, l'approximation normale n'est pas fiable). L'écart rétréci sert au classement et s'affiche comme « estimation prudente ». Tout le reste est « exploratoire ». La couleur n'est jamais le seul porteur de l'information (texte « Signal » visible).

## 6. Validation par simulation (tests à graine fixe)

1. Joueur simulé identique à la population : la proportion de « Signal » reste compatible avec le seuil, et z suit approximativement N(0, 1).
2. Joueur simulé avec un vrai écart de +10 points contre un héros vu 40 fois : détecté dans la majorité des cas.
3. Rétrécissement : erreur quadratique moyenne inférieure à celle des écarts bruts sur des données hétérogènes.
4. Correction d'auto-inclusion : sans elle, l'écart estimé est biaisé vers 0 quand mₖ/nₖ est grand ; avec, il ne l'est plus.

**Résultats mesurés** (20 héros, 3 héros joués, 6 adversaires par match, modèle logistique additif, 60 simulations par ligne) :

| Matchs du joueur | Matchs contre H | Écart vrai contre H | Puissance |
|---|---|---|---|
| 200 | ≈ 60 | ≈ +16 pts | 0,03 |
| 400 | ≈ 120 | ≈ +17 pts | 0,42 |
| 400 | ≈ 120 | ≈ +24 pts | 0,83 |
| 1 000 | ≈ 300 | ≈ +17 pts | 0,97 |
| 1 000 | ≈ 300 | ≈ +9 pts | 0,20 |

Sous l'hypothèse nulle (référence mince, ≈ 80 matchs par cellule) : z de moyenne ≈ 0 et d'écart-type entre 0,85 et 1,15, et moins de 15 % des simulations avec au moins un « Signal ».

**Ce que ça veut dire.** L'outil est prudent : avec quelques centaines de matchs, seul un écart fort et souvent rencontré ressort. C'est voulu : un faux « tu es mauvais contre Haze » coûte plus cher qu'un vrai écart non signalé, qui reste visible en exploratoire avec son intervalle.

**Révisé en m2 (docs/10-methode-m2.md)** : le niveau habituel est désormais retiré en log-odds, plus en points.

**Limite identifiée.** Un handicap réel contre H se répercute en partie sur les autres adversaires présents dans les mêmes matchs (environ un quart ici), ce qui gonfle μ et réduit le contraste. Séparer les effets demande un modèle multivarié (régression logistique sur la composition complète) : piste pour une version suivante.

## 7. Vérification sur un compte réel

Compte public 743387086, 90 derniers jours, le 08/12/2026 : 274 matchs analysés, 9 écartés (composition ou badge inconnus), aucun repli « tous héros ». Premier calcul : 57 références téléchargées en 19 s (4 en parallèle) ; ensuite tout vient du cache.

Ce compte gagne beaucoup plus que la population de ses matchs : μ ≈ −24 points de défaites. Tous les héros affichent donc un écart brut d'environ −24 points, ce qui ne dit rien sur un héros en particulier. τ² estimé à 0 : rien ne distingue un héros des autres au-delà du bruit, aucun « Signal » (plus petite q-valeur 0,52, alors qu'un adversaire montre 1 défaite pour 12,4 attendues sur 23 matchs, soit −26 points par rapport à son niveau, z = −2,5). C'est le comportement voulu : 44 tests, et un z de 2,5 isolé est attendu par hasard.

## 8. Interface

**Réflexion.** La page doit répondre en quelques secondes à « contre qui je perds plus que d'habitude », et laisser vérifier chaque chiffre.

**Critique.**

- Afficher l'écart à la population (d) noie tout sous μ : sur le compte ci-dessus, 44 lignes à environ −24. L'écart utile est **d − μ**, celui que teste l'étiquette. μ s'affiche une fois, en tête, en phrase.
- Les défaites attendues sont justes mais se lisent à l'envers. On affiche en **victoires** (le calcul est symétrique : victoires attendues = N − E, écart en victoires = −(d − μ)). Positif = mieux que d'habitude.
- Un chiffre sans intervalle fait croire à une précision qui n'existe pas. Chaque écart porte son intervalle à 95 % (± 1,96 s), en texte et sur un petit graphe en forêt (SVG maison, échelle commune, zéro marqué). Le graphe double le texte, il ne le remplace pas (masqué aux lecteurs d'écran).
- Les victoires attendues tirées de la population ne collent pas avec l'écart affiché (27 victoires pour 16,7 attendues, mais « +6 points » une fois μ retiré). On affiche donc les victoires attendues **à mon niveau** : N − E − μN/100, si bien que victoires − attendues = écart × N / 100 exactement.
- Trier par écart brut met en tête les héros vus 3 fois. On trie par écart **rétréci**, le moins bon en tête (la question est « contre qui je perds plus »). Quand τ² = 0, tout est ramené à μ et le rétrécissement ne départage plus : on départage alors par z, l'écart rapporté à sa précision (vu en vérifiant sur le compte réel : sans ça, l'ordre devenait celui des identifiants).
- Couleur : jade pour mieux, rose pour moins bien, seulement sur les lignes « Signal » ; les autres restent neutres. Le mot « Signal » ou « exploratoire » est toujours écrit.

**Décision.** Deux onglets (Adversaires, Alliés), un tableau sémantique : héros, matchs, victoires (observées / attendues), écart à ton niveau avec intervalle, graphe en forêt, statut. En tête : période, matchs analysés et écartés, niveau général. Premier calcul avec progression des téléchargements ; ensuite immédiat. Recalcul quand un import se termine.

## 9. Hors périmètre de cette version

« Absent » (héros jamais rencontré ou banni), lecture par patch, bootstrap par sessions (§7 de la note de méthode) : versions suivantes.

## Références

- Benjamini, Y. et Yekutieli, D. (2001). The control of the false discovery rate in multiple testing under dependency. *Annals of Statistics*, 29(4).
- DerSimonian, R. et Laird, N. (1986). Meta-analysis in clinical trials. *Controlled Clinical Trials*, 7(3).
- Efron, B. et Morris, C. (1975). Data analysis using Stein's estimator and its generalizations. *JASA*, 70(350).
