# Refonte de l'interface

Date : 15/12/2026. Demande de josselin : « une interface bien meilleure, au niveau de ce qui se fait de mieux (DPM.lol, etc.) ». Ordre habituel : constat, références, critique, décision. Décision résumée dans l'ADR 0007. Polices et couleurs remplacées le 16/12 par l'ADR 0008 (direction « Précision » : Geist et Geist Mono, palette graphite).

## 1. Constat sur l'interface actuelle

Captures du 15/12 (`lockiq/*.png` dans les fichiers du projet) :

- **Chaque vue commence par un titre de 36 px et une phrase.** Environ 140 px de hauteur perdus avant la première donnée, sur un écran de 800 px. Les outils de référence donnent cette place aux chiffres.
- **Hiérarchie plate.** Tous les nombres ont la même taille et la même graisse. Dans la vue Matchs, le résultat, le K/D/A et la date pèsent autant. L'œil n'a pas de point d'entrée.
- **Portraits minuscules** (20 px). Le portrait est le repère le plus rapide pour identifier un héros. Ici il sert de décoration.
- **Listes déroulantes natives** : fond gris clair et chevron de WebKitGTK sous Linux, rendu différent sous Windows. C'est ce qui fait le plus « pas fini ».
- **Texte répété** : la colonne « Statut » de la vue Meta écrit « exploratoire » sur presque toutes les lignes. Le mot reste nécessaire (la couleur ne doit jamais porter seule l'information), mais il ne doit pas occuper une colonne.
- **Vue d'ensemble pauvre** : cinq chiffres, puis le panneau d'import. Aucun héros, aucune forme récente.
- **Barre d'état** : l'identifiant brut du compte (`743387086`), qui ne dit rien à l'utilisateur.

Ce qui marche et qu'on garde : la palette encre et jade (identité propre, contrastes mesurés), les tableaux sémantiques, le graphe en forêt, la navigation au clavier, le tiroir de détail dans la vue Matchs.

## 2. Références étudiées

Pages ouvertes le 15/12 dans un navigateur sans extension, à 1440 × 900 : OP.GG (profil, liste des champions, page d'un champion), Statlocker (profil Deadlock), Blitz (liste par paliers LoL, accueil Deadlock), DPM.lol (accueil). U.GG, Mobalytics (profil), Porofessor, Tracklock et deadlock.blast ont refusé l'accès automatisé (403 ou connexion refusée). Pour eux, l'analyse se limite à ce qui est commun aux autres. Rien n'est repris tel quel : ni code, ni image, ni icône.

Techniques observées :

1. **Ligne de match à trois niveaux** (OP.GG, Statlocker). Le résultat est porté par une bande colorée à gauche et répété en texte. Un portrait de 40 à 48 px sert de point d'entrée. Le K/D/A est en gras, et le ratio en petit et en gris dessous. Le contexte (mode, durée, date) passe en petit sur deux lignes. On lit une ligne en une seconde sans lire les colonnes.
2. **Regroupement par jour** (Statlocker) : un en-tête « sam. 12 déc. » suivi du bilan du jour (11 V, 4 D). La session devient visible sans graphique.
3. **Profil en tête** (OP.GG, Statlocker) : identité, puis trois ou quatre chiffres clés en grand (taux de victoire, KDA), puis les héros les plus joués avec leur portrait, leur effectif et leur taux.
4. **Densité maîtrisée** : 13 px pour les données, 11 à 12 px pour les libellés secondaires, chiffres tabulaires, alignés à droite. Beaucoup d'information, mais un seul élément saillant par ligne.
5. **Barre d'outils compacte** (Blitz, OP.GG) : filtres sur une seule ligne, en contrôles segmentés pour les petits choix (rôle, résultat) et en listes pour les longs (héros).
6. **Couleur sémantique** des taux (OP.GG colore les taux selon des seuils, Blitz colore les paliers S, A, B).
7. **Panneau latéral de synthèse** (Statlocker) : listes libellé et valeur en deux colonnes, groupées par thème (combat, économie).

## 3. Critique : ce qu'on prend, ce qu'on refuse

| Technique | Verdict | Raison |
|---|---|---|
| Ligne à trois niveaux, portrait 32 px, bande de résultat | **Pris** | Gain de lecture net, aucun coût. La bande fait 3 px : OP.GG teinte toute la carte, c'est lourd et ça baisse le contraste du texte. |
| Regroupement par jour avec bilan V/D | **Pris** | Donnée exacte, sans interprétation. Prépare les sessions (F25). |
| Profil en tête avec héros principaux | **Pris** | Comble le trou de la vue d'ensemble. Le taux de chaque héros garde son intervalle et son N, comme partout (méthodologie §2). |
| Paliers S, A, B, C (Blitz, OP.GG) | **Refusé** | Sur 15 à 60 matchs par héros, un palier affirme un classement que les intervalles ne permettent pas. Notre méthode ne connaît que « signal » et « exploratoire » (docs/02 §6). Les signaux sont mis en avant, mais sans paliers. |
| Couleur des taux par seuils fixes (OP.GG : bleu au-dessus de 50 %) | **Refusé** | 55 % sur 9 matchs n'est pas un résultat. **Chez nous, la couleur se mérite** : jade ou rose seulement quand l'intervalle à 95 % exclut la référence (Meta : signal après Benjamini-Hochberg). Le reste est en ivoire. C'est la seule différence visuelle entre un fait et du bruit. |
| Résultat d'un match en couleur | **Pris** | Un résultat est un fait, pas une estimation. Toujours doublé du mot. |
| Graphe en radar (Statlocker) | **Refusé** | On compare mal des angles et des aires, et l'ordre des axes change la forme. Des barres alignées disent la même chose mieux. |
| Anneau de taux de victoire (OP.GG) | **Refusé** | Un nombre en grand avec son intervalle se lit plus vite et plus juste. |
| Cartes encadrées, bandeaux, dégradés, lueurs, néons | **Refusé** | Préférences de josselin, et bruit visuel. Les sections sont séparées par l'espace et un filet, pas par des boîtes. |
| Note en lettre par match (Statlocker : S, A, B) | **Refusé** | Score opaque, non défini dans notre méthode. |
| Barre d'icônes à la place des libellés | **Refusé** | Cinq vues seulement : les libellés tiennent et se lisent sans infobulle. |

## 4. Décisions

### Système visuel

- **Polices** : deux, inchangées. Inter pour toutes les données et l'interface. Fraunces seulement pour le titre de vue et les grands chiffres du profil. Les chiffres des tableaux restent en Inter tabulaire : une serif dans une colonne de nombres gêne l'alignement visuel.
- **Échelle** : 12 px (libellés secondaires), 13 px (tableaux), 14 px (texte), 15 px (valeur principale d'une ligne), 22 px (titre de vue), 32 px (chiffres clés du profil). Interligne serré dans les tableaux.
- **Couleurs** : palette existante, plus deux tons. Contrastes mesurés (WCAG 2.2, texte normal ≥ 4,5:1) :

| Token | Valeur | Sur encre | Sur surface | Sur surélevé |
|---|---|---|---|---|
| ivory | #f4ebdd | 15,1 | 13,1 | 11,5 |
| muted | #a4b3aa | 8,2 | 7,1 | 6,2 |
| faint (nouveau) | #7f9188 | 5,4 | 4,6 | 4,1, **interdit** |
| jade | #78c3a6 | 8,6 | 7,5 | 6,6 |
| rose | #e28d88 | 7,1 | 6,2 | 5,4 |
| raised (nouveau, fond) | #22312d | | | |

  `faint` sert aux libellés tertiaires (unités, en-têtes de colonnes), jamais sur `raised`.

- **Surfaces** : trois niveaux seulement. Encre pour le fond, surface pour la barre latérale et le tiroir, surélevé pour le survol et la ligne sélectionnée. Pas d'ombre.
- **Portraits** : 32 px dans les lignes, 24 px dans les compositions, 40 px dans le profil, coins de 6 px. Sans portrait chargé, une pastille avec l'initiale.
- **Contrôles** : listes natives gardées (clavier, lecteurs d'écran, aucune dépendance), mais redessinées (`appearance: none`, chevron SVG, bordure `border-strong` à 3,7:1). Contrôle segmenté (boutons radio natifs) pour les choix de deux à quatre options.
- **Mouvement** : une animation par vue au plus, l'entrée du contenu (160 ms, expo.out), déjà en place. Le survol change la couleur sans transition de taille. `prefers-reduced-motion` coupe tout.

### Coque

- Titre de vue en 22 px sur une seule ligne, phrase d'aide en dessous en `muted`. On récupère environ 70 px.
- Barre latérale : indicateur actif en barre jade de 2 px, raccourcis en `faint`. En bas, le compte actif (nom Steam si connu, sinon identifiant) et l'état de l'import, qui remplacent la barre d'état du bas.

### Vues, dans l'ordre de réalisation

1. **Matchs** (vitrine du nouveau système) : lignes à trois niveaux, groupes par jour avec bilan, barre de filtres compacte, tiroir avec en-tête à portrait et compositions avec portraits.
2. **Vue d'ensemble** : profil en tête (chiffres clés en Fraunces, intervalle sous le taux), héros principaux (portrait, matchs, taux et intervalle en barre), 20 derniers résultats, puis l'import, plus discret.
3. **Meta** : synthèse compacte en tête. Les signaux, s'il y en a, sont mis en avant au-dessus du tableau. Colonne « Statut » remplacée par un marqueur dans la ligne : « Signal » écrit en couleur, sinon rien de répété, et la légende dit que les autres lignes sont exploratoires. Graphe en forêt plus large, avec graduations en en-tête.
4. **Lab** : mêmes contrôles et même tableau, panneau de requête sur fond `surface`.

Chaque étape est vérifiée dans l'appli réelle sous Linux (captures), puis montrée à josselin avant la suivante.

### Vérifications à chaque étape

- Contrastes recalculés pour toute nouvelle couleur (script, pas à l'œil).
- Parcours au clavier de la vue : ordre de focus, focus visible, tiroir fermable par Échap.
- Lint, types, tests existants verts.

## 5. Vue d'ensemble (16/12)

**Constat.** Cinq chiffres en grand, une phrase de portée, puis l'import et quatorze lignes de couverture. La vue répond à « combien de données ai-je ? » mieux qu'à « où en suis-je ? ». Aucun héros, aucune forme récente, aucun repère de niveau.

**Réflexion.** Les profils de référence (OP.GG, Statlocker) répondent en un coup d'œil à trois questions : quel est mon niveau, que je joue, comment ça se passe en ce moment. Toutes les données sont déjà en base.

**Critique, élément par élément.**

- *Niveau.* L'API ne donne pas mon rang, seulement le badge moyen de chaque match. On affiche donc le **badge médian de mes 20 derniers matchs**, nommé comme tel (« niveau de vos matchs »). La médiane résiste aux matchs extrêmes, et 20 matchs suivent le niveau actuel sans trop varier.
- *Héros principaux.* C'est la requête du Lab regroupée par héros, pour que les deux vues ne divergent jamais. Le taux de chaque héros garde son intervalle de Wilson et son effectif. Aucune couleur : le Lab ne teste rien (docs/04), et la couleur se mérite (ADR 0007). Six héros au plus, triés par nombre de matchs. Un lien ouvre le Lab pour la suite.
- *Forme récente.* Un taux sur 20 matchs a un intervalle d'environ ±20 points. L'afficher en pourcentage ferait croire à une tendance. On montre donc la **suite des 20 résultats**, chacun avec le portrait du héros joué et une bande de résultat, suivie du décompte (« 14 V · 6 D »), sans pourcentage. C'est un fait, pas une estimation.
- *Couverture.* Elle reste utile pour juger les analyses, mais ce n'est pas l'information principale. Elle passe en bas, dans un bloc repliable « Données importées », avec l'import. L'état de l'import est déjà visible en permanence dans la barre latérale.
- *Rejeté : courbe de taux de victoire dans le temps.* Avec 10 à 30 matchs par semaine, une courbe hebdomadaire oscille surtout par hasard, et l'œil y lit des tendances. Le Lab permet de regrouper par semaine, avec les intervalles.

**Décision.** De haut en bas : bandeau d'identité (emblème du niveau, compte, période couverte), chiffres clés (matchs, taux de victoire avec IC, K/D/A, KDA, âmes par minute), puis deux colonnes : héros principaux à gauche, 20 derniers matchs à droite. En bas, le bloc repliable « Données importées ».

## 6. Meta (16/12)

**Constat.** Le chiffre le plus important de la vue, le niveau habituel (+23 points), est noyé dans une phrase de deux lignes. Une note de méthode s'intercale entre les filtres et les onglets. Les en-têtes du tableau passent sur deux lignes. Chaque ligne répète « exploratoire », ce qui ne dit rien. Le graphe en forêt, seule lecture visuelle de l'incertitude, fait 160 px, sans graduation, et se retrouve écrasé au milieu de la ligne.

**Réflexion.** La vue répond à une seule question : contre (ou avec) quels héros je fais moins bien, ou mieux, que d'habitude, et est-ce que ça dépasse le hasard. Le lecteur doit voir en premier son niveau de référence, puis les écarts, puis leur incertitude. Les sites de référence (OP.GG, Statlocker) montrent des « matchups » en liste de taux bruts colorés par seuil : c'est exactement ce que la méthode refuse (pas de référence, pas d'intervalle). On garde notre contenu et on reprend seulement leur lisibilité : un chiffre clé en tête, une ligne par héros avec portrait, un graphique lisible d'un coup d'œil.

**Critique, élément par élément.**

- *Niveau habituel.* Passe en chiffre clé, comme dans la Vue d'ensemble, avec à côté le nombre de matchs analysés (et écartés) et le nombre de signaux. Pas de couleur : ce n'est pas un écart testé contre une référence extérieure, c'est le zéro de la vue.
- *Signaux.* S'il y en a, une ligne au-dessus du tableau les nomme (portrait, écart), cliquable vers les matchs. Sinon le chiffre clé « 0 » et sa phrase suffisent, sans bandeau vide.
- *Colonne « Statut ».* Supprimée (ADR 0007). « Signal » est écrit en couleur sous le nom du héros concerné, « faible effectif » en gris au même endroit. La légende dit que toutes les autres lignes sont exploratoires.
- *Graphe en forêt.* Devient la colonne principale : 320 px, axe commun gradué en en-tête (−axe, −axe/2, 0, +axe/2, +axe), repères verticaux discrets et trait plein au zéro (votre niveau). Point et intervalle gris tant que l'intervalle contient zéro ou que le test ne le retient pas ; jade ou rose seulement pour un signal.
- *Écart chiffré.* Sur deux niveaux : l'écart en points, puis l'intervalle en petit dessous. Les en-têtes sont raccourcis pour tenir sur une ligne (« Victoires / attendues », « Écart (IC 95 %) »).
- *Filtres.* Mêmes listes, libellés au style des autres vues (capitales mono). La note « mode normal uniquement, pas de durée » rejoint la méthode, sous le tableau.
- *Rejeté : barre de taux brut par héros.* Elle inviterait à comparer des taux qui n'ont pas la même référence (on ne joue pas contre Kelvin au même badge que contre Paradox). Seul l'écart à l'attendu est comparable d'une ligne à l'autre.

**Décision.** De haut en bas : filtres, onglets Adversaires / Alliés, chiffres clés (niveau habituel, matchs analysés, signaux), signaux nommés s'il y en a, tableau (héros, matchs, victoires / attendues, écart, graphe en forêt gradué), puis légende et méthode.

## 7. Lab (16/12)

**Constat.** Le Lab a déjà les portraits et l'intervalle en barre, mais il garde l'ancien style ailleurs : titres de sections et libellés en texte courant alors que les autres vues sont passées aux capitales mono, champ de nom et liens d'export dispersés en haut à droite, taux et intervalle entre crochets sur une seule ligne, barre d'intervalle de 120 px sans graduation, lignes à faible effectif seulement grisées.

**Réflexion.** Le Lab est l'outil d'exploration : on y passe du temps à modifier la requête. Le constructeur doit se lire comme un panneau à part, le résultat comme les tableaux de Meta et Repères, pour qu'un taux se lise partout de la même façon.

**Critique, élément par élément.**

- *Constructeur.* Panneau sur fond `surface`, le seul de l'appli : il sépare ce qu'on règle de ce qu'on lit, sans encadrer chaque bloc. Titres de sections et libellés au style des filtres (capitales mono).
- *Barre d'actions.* Une seule ligne : nom et « Enregistrer » à gauche ; export CSV, export et import .lockiq, « Comparer deux cohortes » à droite, tous en boutons de même hauteur. Les liens soulignés pour des actions de fichier prêtaient à confusion avec la navigation.
- *Taux.* Sur deux niveaux comme dans Meta : le taux, puis l'intervalle en petit. Pas de couleur : le Lab ne teste rien (docs/04, ADR 0007).
- *Barre d'intervalle.* 160 px, axe commun 0–100 % gradué en en-tête, repère au taux d'ensemble. Elle devient lisible d'une ligne à l'autre.
- *Faible effectif.* « faible effectif » écrit sous le libellé, en plus du gris : la couleur ne porte jamais seule l'information.

**Décision.** Constructeur en panneau `surface`, barre d'actions unique, tableau aligné sur Meta et Repères. La logique (requêtes, comparaison, fichiers) ne change pas.
