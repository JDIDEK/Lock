# Note de méthode statistique

Version de méthode : `m1` (08/12/2026). Cette note remplace et précise la section 14 du cahier des charges v2.1.

Chaque sujet suit le même ordre : **réflexion** (la question posée), **critique** (ce qui ne va pas dans l'approche naïve ou dans le cahier), puis **décision** (ce qu'on implémente). Rien n'est codé avant d'avoir été écrit ici.

---

## 0. Le principe de départ : définir ce qu'on estime

**Réflexion.** Un chiffre n'a de sens que si l'on sait de quelle question il est la réponse. « Haze adverse : 72 % de défaites » répond à : *parmi mes matchs éligibles où Haze était dans l'équipe adverse, quelle proportion ai-je perdue ?* C'est une **proportion conditionnelle observée**, rien de plus.

Le joueur, lui, se pose une autre question : *est-ce que je m'en sors moins bien contre Haze que ce à quoi je devrais m'attendre ?* C'est une question de **comparaison à un attendu**, qui demande de préciser l'attendu.

**Critique.** Le cahier compare le taux contre H au winrate global du joueur. Ça mélange trois effets :

1. **La force propre de H.** Si Haze est forte ce patch, tout le monde perd plus souvent contre elle. Ce n'est pas un problème personnel.
2. **Les héros que je joue.** Si je joue surtout des héros que Haze contre naturellement, mon taux de défaite monte mécaniquement.
3. **Le chevauchement.** Les matchs contre Haze font partie du winrate global : on compare un sous-ensemble à un tout qui le contient. L'écart est dilué et les deux mesures ne sont pas indépendantes.

**Décision.** Chaque métrique affichée est accompagnée de sa définition exacte (population, condition, mesure), de son effectif et de sa version de méthode. On distingue toujours trois niveaux de lecture, qui répondent à trois questions différentes :

| Niveau | Question | Outil (section) |
|---|---|---|
| Descriptif | Que s'est-il passé ? | Proportion + intervalle de Wilson (§2) |
| Comparatif interne | Est-ce différent de mes autres matchs ? | Écart avec le complément disjoint + intervalle de Newcombe (§3) |
| Comparatif standardisé | Est-ce différent de ce qu'on attendait vu les héros joués, le rang et la période ? | Observé / attendu, standardisation indirecte (§4) |

Le troisième niveau est le seul qui mérite le mot « personnel ». C'est lui qui porte la promesse du produit.

---

## 1. Les données : ce qu'on mesure et ce qu'on ne mesure pas

**Réflexion.** Toute inférence suppose que les matchs analysés représentent les matchs joués.

**Critique.**

- **Historique incomplet.** L'API ne renvoie l'historique complet que si le compte est ami avec un de ses bots (voir le spike). Sinon, seuls les matchs déjà stockés sont renvoyés. Si les matchs manquants sont manquants *au hasard* par rapport au résultat, les proportions restent sans biais, avec seulement moins de précision. On n'a aucune raison de penser que l'absence d'un match dépend de sa victoire, mais on ne peut pas le prouver.
- **Résultat.** `player_match_outcome` vaut 1 (victoire), 2 (défaite), 3 (pénalisé), 4 (groupe pénalisé) ou 5 (non comptabilisé). Recoder un abandon en défaite introduirait un biais. Mesure réelle (spike) : le champ vaut 0 pour tout l'historique antérieur au 31/07/2026, soit 29 % des matchs du compte testé. Pour ces matchs, le résultat est dérivé de `match_result == player_team` (validé 284/284 sur la période où les deux existent) et l'abandon de `abandoned_time_s > 0` ; pénalités et non comptabilisés y sont indiscernables.
- **Matchmaking.** Le matchmaking de Deadlock cherche à équilibrer les parties et tient compte de la maîtrise de chaque héros (source dans le cahier). Conséquence : les winrates individuels sont **tirés vers 50 %** par construction, et les écarts observés sont plus petits que les vraies différences de niveau. Un écart de 5 points est donc déjà notable.

**Décision.**

- Population par défaut : `game_mode = normal`, matchs humains, résultat victoire ou défaite, qu'il vienne de l'API ou de la règle dérivée. Les autres valeurs sont comptées et affichées par motif, jamais imputées. La part de résultats dérivés fait partie de la couverture affichée.
- La **couverture** est toujours visible : matchs reçus, éligibles, avec composition complète, avec détail.
- L'hypothèse « manquant au hasard » est écrite dans la page Méthodologie, avec un test simple : comparer le winrate des périodes bien couvertes et mal couvertes. Si l'écart dépasse l'incertitude, on affiche un avertissement.

---

## 2. Une proportion et son incertitude

**Réflexion.** Avec N matchs et V victoires, le modèle de base est binomial : chaque match est une épreuve de Bernoulli de probabilité θ. L'estimateur est p̂ = V/N.

**Critique.** L'intervalle « de Wald » (p̂ ± 1,96·√(p̂(1−p̂)/N)), le plus enseigné, couvre très mal la vraie valeur quand N est petit ou p̂ proche de 0 ou 1. Il donne même un intervalle de largeur nulle à 0/5 ou 5/5. Brown, Cai et DasGupta (2001) montrent que sa couverture réelle peut tomber bien en dessous de 95 %, même pour N assez grand. L'intervalle de Wilson (1927) garde une couverture proche du niveau annoncé dès les petits effectifs.

**Décision.** Intervalle de **Wilson à 95 %**, formule du cahier conservée. Exemple vérifié : 18 défaites sur 25 donnent 72 %, IC [52,4 % ; 85,7 %]. N = 0 → « non calculable ». Une proportion n'est jamais affichée sans son intervalle et son N.

---

## 3. Comparer à mes autres matchs

**Réflexion.** Pour dire « je perds plus contre H que d'habitude », on compare deux groupes : les matchs avec H adverse et **tous les autres**.

**Critique.** Comparer au taux global (qui contient les matchs contre H) viole l'indépendance et dilue l'écart. Exemple illustratif : 100 matchs, 46 défaites, dont 18 sur les 25 contre Haze.

- Contre le global : 72 % contre 46 %, écart de 26 points.
- Contre le complément : 72 % contre 28/75 = 37,3 %, **écart de 34,7 points**.

La bonne comparaison donne un écart plus grand et une incertitude correcte.

**Décision.** Écart = taux(groupe) − taux(complément disjoint). Intervalle de **Newcombe** (méthode hybride score, 1998), construit à partir des deux intervalles de Wilson : il garde de bonnes propriétés en petits effectifs. Exemple : écart de 34,7 points, IC [12,1 ; 51,7]. Quand deux cohortes du Data Lab se recouvrent, cette comparaison est désactivée et le recouvrement est affiché (F17).

---

## 4. Comparer à ce qu'on attendait : observé / attendu

**Réflexion.** L'épidémiologie traite ce problème depuis longtemps : on ne compare pas la mortalité brute de deux populations d'âges différents. On calcule pour chaque individu le risque attendu selon une référence, puis on compare le nombre observé d'événements à la somme des risques attendus. C'est la **standardisation indirecte** (ratio standardisé, Breslow et Day, 1987).

Appliquée ici : pour chaque match où H est adverse, la référence de population (`hero-counter-stats`, même rang moyen, même période, même mode) donne la probabilité qu'un joueur jouant *mon héros de ce match* perde contre H. On note pᵢ cette probabilité attendue.

- Défaites observées : O = Σ défaites.
- Défaites attendues : E = Σ pᵢ.
- Ratio standardisé : O/E. Excès : O − E, en défaites ou en points (100·(O−E)/N).
- Sous l'hypothèse « je suis comme la population », O suit une loi de Poisson-binomiale de moyenne E et de variance V = Σ pᵢ(1−pᵢ). Le score z = (O − E)/√V mesure la compatibilité avec cette hypothèse. Pour les petits N, la loi exacte se calcule par convolution, pour quelques centaines de matchs au plus.

**Critique.**

- Ce calcul neutralise la force propre de H et l'effet des héros joués. Il ne neutralise pas tout : le groupe, la forme du jour et la qualité des coéquipiers restent non contrôlés.
- La référence de population est elle-même une estimation. La première version supposait plusieurs milliers de matchs par paire, donc une incertitude négligeable. **Les mesures du spike l'infirment en haut du classement** : à Eternus (badges 111–116, 30 jours), la paire héros/adversaire médiane a 37 matchs, et 22 pour le premier décile. Ignorer cette incertitude rendrait le score z trop optimiste, donc trop de « Signal ». Piège supplémentaire : quand plusieurs de mes matchs utilisent la même cellule de référence, leurs erreurs sont parfaitement corrélées, elles ne se compensent pas.
- Le rang moyen de la partie est un filtre de match, pas le rang personnel. C'est la meilleure approximation disponible.

**Décision sur la référence (révisée après le spike).**

- Une cellule de référence k est **l'estimation de population réellement utilisée**, identifiée après élargissement et repli : en temps normal (mon héros, héros adverse, tranche de rang, période) ; après repli, (héros adverse, tranche de rang, période), partagée par tous mes héros. Si mₖ de mes matchs l'utilisent et qu'elle repose sur nₖ matchs de population, la variance totale devient V = Σ pᵢ(1−pᵢ) + Σₖ mₖ² p̂ₖ(1−p̂ₖ)/nₖ. Le second terme est l'incertitude de la référence, comptée par estimation et non par match ni par héros joué, pour respecter la corrélation : deux matchs qui utilisent la même estimation partagent la même erreur.
- La tranche de rang part du badge moyen de mes matchs et s'élargit (± 1 sous-rang, puis ± 1 palier) jusqu'à nₖ ≥ 200. Si la période mensuelle reste trop mince, la cellule passe à la période d'analyse entière. Au-delà, repli sur le taux du héros adverse tous adversaires confondus, signalé.
- La tranche et la période réellement utilisées sont enregistrées avec le résultat.

**Décision.** Le niveau standardisé est **le chiffre principal de la vue Meta**, présenté ainsi : « Contre Haze : 18 défaites pour 13,0 attendues (+5,0), sur 25 matchs. » Le taux brut et l'écart interne restent accessibles dans le détail. Si la référence de population manque, la vue revient au niveau comparatif interne, et le dit.

---

## 5. Classer sans se faire piéger par le hasard : le rétrécissement

**Réflexion.** Une tier list personnelle classe une quarantaine de héros sur trois relations (avec, contre, absent). Les héros rencontrés trois fois occupent mécaniquement le haut et le bas du classement : avec 3 matchs, 0 % ou 100 % arrivent souvent par hasard. C'est la **régression vers la moyenne**.

**Critique.** Le cahier propose un lissage (V + k·p0)/(N + k) avec k = 20 fixé à la main. L'idée est bonne : c'est un estimateur bayésien avec un a priori Bêta. Mais k est arbitraire : trop grand, il efface les vrais écarts ; trop petit, il ne protège de rien. Efron et Morris (1975) montrent qu'on peut **estimer la force du rétrécissement à partir des données elles-mêmes** : c'est le Bayes empirique.

**Décision.** Modèle **Bêta-binomial à Bayes empirique** :

- Pour une relation donnée (par exemple « contre »), chaque héros h a un taux θₕ tiré d'une loi Bêta(α, β) commune au joueur.
- α et β sont estimés sur l'ensemble des héros du joueur par maximum de vraisemblance marginale (loi bêta-binomiale), avec repli sur la méthode des moments si l'optimisation ne converge pas, et un plancher de stabilité.
- Estimation affichée pour le classement : moyenne a posteriori (Vₕ + α)/(Nₕ + α + β). L'intervalle affiché est l'intervalle de crédibilité à 95 % de la loi Bêta a posteriori.
- Le k du cahier devient α + β, **estimé** et affiché dans la page Méthodologie (« force du rétrécissement : équivalent de 34 matchs »), avec analyse de sensibilité en test.
- Même logique pour l'observé / attendu : le ratio O/E est rétréci vers 1 avec un a priori Gamma estimé de la même façon (modèle Poisson-Gamma).

Gelman, Hill et Yajima (2012) montrent qu'un modèle hiérarchique de ce type répond aussi en grande partie au problème des comparaisons multiples : les estimations extrêmes et peu fondées sont ramenées vers le centre au lieu d'être retenues.

---

## 6. Comparaisons multiples : quand appeler ça un « signal »

**Réflexion.** 40 héros × 3 relations = 120 comparaisons. Au seuil classique de 5 %, on s'attend à environ 6 « écarts significatifs » **même si le joueur est parfaitement moyen partout**.

**Critique.** Le cahier parle de « signal » sans règle. Un étiquetage sans correction produirait des faux signaux à chaque ouverture de l'app. À l'inverse, la correction de Bonferroni est si stricte qu'elle ne signalerait presque rien sur des effectifs personnels.

**Décision.** Un écart reçoit l'étiquette « Signal » seulement si deux conditions sont réunies :

1. **Statistique** : la q-valeur de Benjamini-Hochberg (1995), calculée sur la famille de tests affichée dans la vue, est inférieure à 0,10. Autrement dit, on accepte qu'en moyenne au plus 10 % des signaux affichés soient faux.
2. **Pratique** : l'excès rétréci dépasse **5 points**. C'est l'écart minimal jugé utile pour décider d'un choix de héros, compte tenu du matchmaking qui comprime les écarts (§1). La valeur est versionnée et ajustable.

Tout le reste est « exploratoire », avec son intervalle. Aucune p-valeur brute n'est affichée seule : l'ASA (Wasserstein et Lazar, 2016) rappelle qu'une p-valeur ne mesure ni la taille d'un effet ni la probabilité qu'une hypothèse soit vraie.

Les seuils d'effectif du cahier (< 10, 10–29, 30–99, ≥ 100) restent comme **repères d'affichage**. Ce n'est plus eux qui décident d'un signal : ce rôle revient à l'intervalle et à la règle ci-dessus.

---

## 7. Indépendance des matchs

**Réflexion.** Le modèle binomial suppose des matchs indépendants.

**Critique.** C'est faux en partie. Les matchs d'une même session partagent la fatigue et la forme, et les matchs joués en groupe partagent les coéquipiers. La dépendance réduit l'**effectif efficace** et rend les intervalles trop étroits.

**Décision.**

- P0 : l'hypothèse est écrite. On mesure l'autocorrélation des résultats successifs ; si elle dépasse le bruit, la page Méthodologie l'affiche.
- P1 : intervalles par **bootstrap par grappes**, la grappe étant la session (F25, matchs espacés de moins de 60 min). On rééchantillonne des sessions entières, pas des matchs, ce qui conserve la dépendance interne.

---

## 8. Changements dans le temps

**Réflexion.** Le jeu change à chaque patch et le joueur progresse.

**Critique.** Agréger 6 mois de matchs mélange plusieurs versions du jeu et plusieurs niveaux du joueur. Un écart peut venir d'un patch et non d'une faiblesse personnelle.

**Décision.** La référence de population est toujours prise **sur la même période** que les matchs du joueur. Pour l'observé / attendu, la période est découpée par mois et la référence est calculée par tranche. Le filtre de période par défaut est 90 jours, modifiable.

---

## 9. Objets : comparer au bon moment

**Réflexion.** « Les joueurs qui achètent l'objet X gagnent 62 % du temps » ne dit pas que X fait gagner.

**Critique.** Biais d'immortalité et causalité inversée : pour acheter un objet cher, il faut être déjà riche, donc souvent déjà en avance. Le cahier le voit et propose de comparer à un « instant de décision commun ». La méthode a un nom en biostatistique : l'**analyse par repère** (*landmark analysis*, Anderson, Cain et Gelber, 1983).

**Décision.** Pour un objet, on fixe un repère (par exemple la minute 15). On ne garde que les joueurs encore en jeu à ce repère et disposant de l'or nécessaire. On compare ceux qui achètent X dans la fenêtre suivant le repère à ceux qui achètent une alternative du même palier, en stratifiant par écart d'or au repère. Le résultat reste descriptif et porte toujours la mention « association, pas effet ».

---

## 10. Expériences personnelles (F27)

**Réflexion.** Le joueur décide de tester quelque chose, par exemple un objet défensif contre Haze. C'est la seule fonctionnalité qui se rapproche d'une démarche expérimentale.

**Critique.**

- **Régression vers la moyenne** (Barnett, van der Pols et Dobson, 2005). On lance une expérience après une mauvaise série, la série suivante est meilleure par simple retour à la moyenne, et l'objet en reçoit le mérite.
- **Analyses multiples a posteriori** : changer la métrique en cours de route jusqu'à trouver un effet.

**Décision.**

- **Préenregistrement** : hypothèse, métrique principale, critères d'inclusion et fenêtre sont figés et horodatés avant le premier match. Les modifier crée une nouvelle expérience.
- **Ligne de base longue** : au moins 30 matchs éligibles avant, sinon l'expérience est marquée « ligne de base faible ».
- **Contrôle concurrent** : on compare l'évolution des matchs concernés (contre Haze) à celle des matchs non concernés sur la même période. C'est une différence de différences : la forme générale du joueur s'annule.
- Le résultat est affiché même s'il est nul, avec son intervalle.

---

## 11. Valider les méthodes par simulation

**Réflexion.** Un estimateur juste sur le papier peut être mal codé.

**Décision.** Chaque méthode a des **tests par simulation** à graine fixe, en plus des tests sur exemples :

- **Couverture** : sur 10 000 jeux simulés de vraie valeur connue, l'intervalle de Wilson à 95 % doit contenir la vraie valeur entre 93 % et 97 % du temps, pour N ∈ {5, 25, 100}.
- **Faux signaux** : un joueur simulé parfaitement moyen ne doit déclencher en moyenne qu'une proportion de « Signal » compatible avec le seuil de FDR.
- **Rétrécissement** : l'erreur quadratique moyenne du Bayes empirique doit être inférieure à celle des taux bruts sur des données simulées hétérogènes.
- **Observé / attendu** : z doit suivre approximativement une loi normale centrée réduite sous l'hypothèse nulle.
- **Concordance** (T10) : 20 matchs réels recomptés à la main.

---

## 12. Reproductibilité

Chaque résultat porte `methodVersion` (`m1`), la QuerySpec, la période, la version de la référence de population et les paramètres estimés (α, β, seuils). Un export CSV permet de tout recalculer. Une analyse ne change jamais en silence : changer de méthode crée une nouvelle version, et l'ancienne reste consultable dans les expériences.

---

## Synthèse des décisions

| Sujet | Cahier v2.1 | Décision `m1` |
|---|---|---|
| Comparaison principale | Taux contre H − winrate global | Observé / attendu standardisé sur la population (héros joué, rang, période) |
| Comparaison interne | Contre le global | Contre le complément disjoint, intervalle de Newcombe |
| Lissage | k = 20 fixé | Bayes empirique Bêta-binomial, force estimée et affichée |
| « Signal » | Non défini | q-valeur BH < 0,10 **et** excès rétréci ≥ 5 pts |
| Seuils de N | Règle de décision | Repères d'affichage seulement |
| Dépendance | Mentionnée | Mesurée en P0, bootstrap par sessions en P1 |
| Objets | Instant de décision commun | Analyse par repère avec stratification par or |
| Expériences | Pré/post | Préenregistrement, ligne de base ≥ 30, différence de différences |
| Validation | Tests d'exemples | + tests par simulation (couverture, FDR, erreur quadratique) |

## Références

- Anderson J. R., Cain K. C., Gelber R. D. (1983). Analysis of survival by tumor response. *Journal of Clinical Oncology*, 1(11), 710–719.
- Barnett A. G., van der Pols J. C., Dobson A. J. (2005). Regression to the mean: what it is and how to deal with it. *International Journal of Epidemiology*, 34(1), 215–220.
- Benjamini Y., Hochberg Y. (1995). Controlling the false discovery rate. *Journal of the Royal Statistical Society B*, 57(1), 289–300.
- Breslow N. E., Day N. E. (1987). *Statistical Methods in Cancer Research, vol. II*. IARC.
- Brown L. D., Cai T. T., DasGupta A. (2001). Interval estimation for a binomial proportion. *Statistical Science*, 16(2), 101–133.
- Efron B., Morris C. (1975). Data analysis using Stein's estimator and its generalizations. *Journal of the American Statistical Association*, 70(350), 311–319.
- Gelman A., Hill J., Yajima M. (2012). Why we (usually) don't have to worry about multiple comparisons. *Journal of Research on Educational Effectiveness*, 5(2), 189–211.
- Newcombe R. G. (1998). Interval estimation for the difference between independent proportions. *Statistics in Medicine*, 17(8), 873–890.
- Wasserstein R. L., Lazar N. A. (2016). The ASA statement on p-values. *The American Statistician*, 70(2), 129–133.
- Wilson E. B. (1927). Probable inference, the law of succession, and statistical inference. *Journal of the American Statistical Association*, 22(158), 209–212.
