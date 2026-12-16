# Méthode m2 : niveau habituel en log-odds, parties comparables

Cadrage écrit avant le code. Suite de docs/02-vue-meta.md (§3 à §6) et de la
piste relevée dans l'étude des sites open source (deadlock-api, OpenDota).

## 1. Constat

La vue Meta compare, pour chaque héros adverse ou allié, mes défaites
observées aux défaites attendues d'après la population, puis retire mon
**niveau habituel** μ. Deux défauts.

**μ est retiré en points.** En m1, l'écart d'un héros vaut
d_H − μ, tout en points de taux de victoire. Sur le compte de test, μ vaut
+23 points. Or un même avantage ne vaut pas le même nombre de points partout :
un joueur qui gagne 73 % des parties où la population en gagne 50 % ne gagne
pas 50 + 23 = 73 % là où la population en gagne 85 %. Il ne peut pas dépasser
100 %, et l'avantage se tasse près des bords. En points, m1 attend donc trop
de victoires contre les héros déjà favorables et pas assez contre les héros
difficiles. Résultat : de faux écarts qui dépendent de la difficulté du
héros, pas de mon jeu. Plus μ est grand, plus l'erreur l'est.

**Mes parties et la référence ne sont pas de même nature.** Les références de
l'API (`hero-counter-stats`, `hero-synergy-stats`, `player-stats/metrics`)
prennent par défaut `match_mode = ranked,unranked`. Mes matchs, eux, sont
filtrés sur le mode de jeu normal seulement : un salon privé ou une partie
contre des bots entrerait dans le calcul et serait comparé à une population
qui n'en contient pas. Le compte de test n'en a aucun (128 non classées, 299
classées), mais rien ne l'empêche.

## 2. Réflexion

Le modèle naturel d'un résultat binaire est logistique : la probabilité de
défaite d'un match i vaut σ(logit qᵢ + δ), où qᵢ est la probabilité de
défaite de la population dans la même cellule de référence et δ mon niveau
habituel, en log-odds. C'est le modèle de Bradley-Terry, celui des
classements Elo, et celui qu'utilise deadlock-api pour ses matchups.
Un δ constant correspond à « je suis meilleur que la population de mes
matchs d'une quantité fixe », qui se traduit en points différents selon qᵢ,
sans jamais sortir de [0, 1].

Estimation de δ : maximum de vraisemblance sur toutes mes observations de la
relation. L'équation de score Σ (yᵢ − σ(logit qᵢ + δ)) = 0 est monotone en δ :
une méthode de Newton converge en quelques itérations, sans optimiseur ni
dépendance.

Pour chaque héros H, les défaites attendues à mon niveau habituel deviennent
E′_H = Σ σ(logit qᵢ + δ̂). L'écart affiché reste en points, lisible :
100·(O_H − E′_H)/N_H, déjà relatif à mon niveau. Sa variance :

- aléa des matchs : Σ q′ᵢ(1 − q′ᵢ), avec q′ = σ(logit q + δ̂) ;
- incertitude de la référence, par cellule k partagée par mₖ de mes matchs :
  la dérivée de q′ par rapport à q vaut q′(1 − q′)/(q(1 − q)), d'où, par la
  méthode delta, mₖ² · [q′ₖ(1 − q′ₖ)]² / (qₖ(1 − qₖ) · nₖ). Avec δ = 0, on
  retrouve exactement le terme de m1.

## 3. Critique

- **L'incertitude de δ̂ n'est pas propagée.** δ̂ repose sur tous mes matchs
  de la relation (souvent plusieurs centaines), contre quelques dizaines par
  héros : son erreur est petite devant celle d'un héros. Elle est aussi
  commune à tous les héros, donc elle déplace la famille entière sans changer
  l'ordre. On la néglige, et la simulation doit le confirmer (z ≈ N(0, 1)).
- **Le même match compte six fois** (une par adversaire) dans l'estimation de
  δ. Le point estimé n'en dépend pas (poids égaux) ; seule son erreur serait
  sous-estimée, et on ne l'utilise pas.
- **Le recentrage reste utile.** Après le décalage en log-odds, la moyenne
  pondérée des écarts est proche de 0 mais pas exactement. Le rétrécissement
  de DerSimonian et Laird et le z gardent ce centre, comme en m1.
- **Le biais de contamination entre adversaires** (docs/02 §6, « limite
  identifiée ») n'est pas réglé : il demande une régression sur la composition
  complète. Hors de cette étape.
- **Filtre de mode côté référence** : la valeur par défaut de l'API convient,
  mais un défaut peut changer sans prévenir. On l'écrit explicitement dans
  chaque requête. La clé de cache ne change pas : la réponse est la même.

## 4. Décision

1. `computeExcess` estime δ en log-odds par Newton, calcule les attendus à mon
   niveau habituel et la variance par la méthode delta ci-dessus. L'écart d'un
   héros est relatif à mon niveau dès le calcul. Le niveau affiché
   (« +23 pts ») reste l'écart global observé moins attendu, en points : c'est
   un fait descriptif, pas un paramètre du modèle.
2. Mes matchs n'entrent dans la Meta et les Repères que si leur mode de match
   est « classé » ou « non classé », comme la référence. Les autres sont
   comptés parmi les matchs écartés, avec la raison.
3. Les requêtes de référence portent `match_mode=ranked,unranked` en clair.
4. Version de méthode `m2`. Le Data Lab ne change pas : un fichier .lockiq
   écrit en `m1` reste lisible.
5. Validation par simulation, graine fixe : un joueur meilleur que la
   population (δ = +1,2, soit environ +25 points) avec des références
   hétérogènes et aucun écart propre à un héros doit garder z ≈ N(0, 1) et
   peu de faux signaux. La même simulation, avec le retrait en points de m1,
   sert de témoin.

## 5. Résultats

Simulation (graine fixe, 100 tirages, 600 matchs du joueur, δ vrai = −1,2 en
log-odds de défaite, force des adversaires dispersée à 1,0, aucun écart propre
à un héros) :

| Méthode | Moyenne de z | Écart-type de z | Tirages avec au moins un faux « Signal » |
|---|---|---|---|
| m1 (niveau retiré en points) | −0,07 | 1,07 | 21 % |
| m2 (niveau en log-odds) | +0,01 | 0,87 | 1 % |

Les tests à graine fixe existants (joueur identique à la population, vrai
écart détecté, rétrécissement, incertitude par cellule) passent sans
changement de seuil : avec δ = 0, m2 retombe exactement sur m1.

Compte de test (743387086, 90 jours, adversaires) : le niveau habituel reste
+23 points, aucun Signal ni avant ni après. Les écarts bougent d'un point au
plus (Abrams −9 → −10, Pocket −8 → −7) : les cellules de référence de ce
compte sont proches de 50 %, là où points et log-odds coïncident. L'écart se
creuse pour un joueur plus éloigné de sa population ou face à des héros très
déséquilibrés, ce que montre la simulation.
