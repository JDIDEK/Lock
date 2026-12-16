# 09 — Refonte « Precision Esport Observatory »

Demande du 16/12 : refonte graphique et ergonomique complète, au niveau de densité
et de lisibilité de DPM, sans rien céder sur la méthode (docs/01, 06, 07, 08).
Ce document fixe les décisions transverses ; chaque vue garde sa section dans
docs/06 à 08 quand elle change de fond.

## 1. Constat

- Direction Précision (ADR 0008) : juste mais filaire. Tout est posé sur le
  canvas, séparé par des traits ; l'œil ne sait pas où commence un bloc.
- Coque : identifiant numérique brut en pied de barre, pas d'icônes, pas
  d'action de synchro hors Vue d'ensemble.
- Premier lancement : un formulaire nu.
- `tauri.conf.json` a encore le fond de l'ancienne palette (`#111918`) : flash
  de couleur au démarrage.

## 2. Réflexion

Le besoin est une **profondeur réelle** : quatre niveaux de surface et des
panneaux qui délimitent les blocs d'analyse (bento), une hiérarchie en trois
vitesses dans chaque bloc (point d'entrée, contexte statistique, métadonnées),
des primitives partagées pour que toutes les vues parlent la même langue.

## 3. Critique

**Contrastes mesurés** (luminance relative WCAG, script dans la PR) sur les
valeurs demandées :

| Texte \ fond | ink #0b0c0f | surface #121418 | raised #1a1d23 | elevated #22262f |
| --- | --- | --- | --- | --- |
| ivory #f0f1f4 | 17,3 | 16,3 | 15,0 | 13,4 |
| muted #9ca0ab | 7,5 | 7,1 | 6,5 | 5,8 |
| faint #767a86 | 4,6 | **4,3** | **3,9** | **3,5** |
| border-strong #4a4f5c | **2,4** | **2,3** | **2,1** | **1,9** |
| border-strong #6b6f79 | 3,9 | 3,7 | 3,4 | 3,0 |

- `faint` proposé échoue sur `surface`, or la plupart des métadonnées vivront
  dans des panneaux `surface`. Décision : **`#7c808c`** (4,96 sur ink, 4,67
  sur surface ; toujours interdit sur raised et elevated).
- `#4a4f5c` ne peut pas contourer un contrôle (< 3:1). Décision : un seul
  `border-strong` **`#6b6f79`** ; aucun contrôle posé sur `elevated` (3,0 limite).
- **Cartes partout.** Josselin a toujours refusé « les cartes encadrées
  partout ». Sa demande vise des panneaux d'analyse, pas des cartes par ligne.
  Décision : un panneau = un bloc d'analyse autonome (radar, tableau, courbe) ;
  jamais de carte dans une carte, les lignes d'un tableau restent des lignes.
- **Liseré lumineux en haut de panneau** : purement décoratif (blanc à 4 %),
  il ne porte aucune information et n'a donc pas d'exigence de contraste.
- **Halo de palier** derrière l'emblème : dégradé radial à la couleur officielle,
  12 % d'opacité, une seule occurrence par écran. C'est la seule entorse au
  « pas de dégradé gratuit » : il porte l'identité de rang, comme la courbe.
- **Avatar Steam** : l'API renvoie une URL `avatars.steamstatic.com`, hors CSP.
  On ajoute ce seul hôte à `img-src` (images uniquement). La requête envoie
  l'identifiant de compte à `api.deadlock-api.com`, déjà destinataire de toutes
  nos requêtes : rien de neuf côté vie privée. Nom et avatar sont gardés dans
  `account` (colonnes existantes), rafraîchis au plus une fois par jour, et
  l'initiale remplace l'avatar hors ligne.
- **Icônes** : SVG 16 px dessinées pour LockIQ (trait 1,5), pas de
  bibliothèque : 9 icônes ne justifient pas une dépendance.
- **Tooltips de graphiques** : un survol seul exclut le clavier. Chaque graphe
  interactif devient focusable, les flèches déplacent le point actif, le
  tooltip suit, et une région `aria-live` lit son contenu.
- **Raccourcis** : on n'affiche pas `⌘` : l'application vise Windows et Linux.

## 4. Décision

Tokens (`src/styles.css`, synchronisés avec `tauri.conf.json`) :

```
ink #0b0c0f · surface #121418 · raised #1a1d23 · elevated #22262f
border #23262e · border-subtle #1b1e25 · border-strong #6b6f79
ivory #f0f1f4 · muted #9ca0ab · faint #7c808c
jade #4fcf98 (fond 9 %) · rose #ff6b6b (fond 9 %) · copper #f5b544
```

Primitives `src/app/ui/` : `Panel`, `KpiTile`, `DeltaPill`, `Kbd`,
`ViewHeader`, `ChartTooltip`, `Icon`, plus les existants (`Segmented`,
`HeroPortrait`, `RankBadge`, `RankChart`).

Ordre de réalisation, un commit vérifiable par étape (captures à 1280 × 800 et
1024 × 640) :

0. Tokens, primitives, coque (barre groupée avec icônes, carte de profil,
   synchro), premier lancement.
1. Vue d'ensemble en bento, courbe de rang interactive.
2. Repères : radar interactif lié au tableau, tooltips des graphes.
3. Meta et Data Lab.
4. Matchs (tiroir élargi), Paramètres et Méthodologie.

Les règles d'or ne bougent pas : couleur méritée, aucun score inventé, tout taux
avec son intervalle et son effectif, jamais la couleur seule.

## 5. Étape 1 : Vue d'ensemble

- Bento sur grille de 12 colonnes quand la zone fait au moins 56 rem (requête
  de conteneur), une colonne en dessous (1024 × 640).
- Courbe de rang : infobulle au survol et curseur clavier (`role="slider"`,
  flèches, Début, Fin) ; chaque cran est un match classé, décrit en une phrase
  (date, rang, héros, résultat).
- Signaux rapides : aucun calcul neuf. Mêmes fonctions et mêmes caches que
  Repères (90 jours, tous héros) et Meta (90 jours, sans filtre) ; seules les
  lignes déjà « Signal » sont reprises, avec un lien vers la vue qui les
  explique. Sans signal, une phrase neutre.
- Héros : un clic ouvre leurs matchs dans la vue Matchs (bandeau « Depuis la
  Vue d'ensemble », Alt+← pour revenir). Forme récente : un clic ouvre le match.
- Données importées : un panneau en pied, avec une jauge par passe d'import.

## 6. Étape 2 : Repères

- Le radar à côté du tableau (5 + 7 colonnes) ne garde des libellés lisibles
  qu'au-delà de 72 rem de zone utile ; en dessous, radar et points forts
  partagent un panneau et le tableau passe dessous. Lisibilité avant gabarit.
- Survol d'un axe du radar : infobulle (médiane brute, percentile, IC, N) et
  ligne du tableau en surbrillance ; l'inverse au survol ou au focus d'une ligne.
  Le clavier passe par le tableau, qui porte les mêmes valeurs.
- Tableau groupé par thème (économie, combat, survie, précision, objectifs),
  badge « Signal » avec flèche et mot, jamais la couleur seule.
- Évolution match par match : curseur clavier et infobulle (date, valeur,
  percentile, héros). Distribution : quantiles P10 à P90 écrits sous la courbe
  plutôt qu'en infobulle, pour qu'ils restent lisibles sans souris.

## 7. Étape 3 : Meta et Data Lab

- Meta : filtres courts en contrôles segmentés (période, tri), listes pour héros
  et rang ; trois chiffres clés ; ruban des signaux nommés ; forêt dans un
  panneau, infobulle au survol (écart, IC, victoires attendues, statut).
  À 1024 px la forêt passe à 288 px et l'en-tête « Victoires / attendues » se
  coupe : le tableau tient sans défilement horizontal.
- Contrôle segmenté : groupe ARIA (`radiogroup`) plutôt que fieldset/legend,
  dont le placement de la légende varie selon le moteur et décalait les
  libellés par rapport aux listes voisines.
- Data Lab : constructeur dans un panneau collant, cohortes A/B en contrôle
  segmenté, phrase de la requête en bandeau, résultat en panneau.
- Comparaison A/B : l'écart A − B est le chiffre principal, avec son IC et une
  barre centrée sur 0. Pas de jade ni de rose : un intervalle qui exclut 0 n'est
  pas un Signal (aucune correction de tests multiples ici), c'est écrit en
  toutes lettres. Cohortes qui se recouvrent : pas de barre, la phrase explique
  pourquoi.
- Requêtes enregistrées : sans requête, trois points de départ (adversaires sur
  100 matchs, durée de partie, semaine par semaine) qui remplissent le
  constructeur. La case « Inverser (NON) » perd le jade (couleur non méritée).

## 8. Étape 4 : Matchs, tiroir, Paramètres

- Matchs : liste dans un panneau, lignes de 56 px avec portrait 36 px et bande
  V/D de 3 px doublée du mot ; en-tête de jour avec pastille « 11 V · 4 D »
  (des faits, donc en couleur). Bandeau de provenance en panneau.
- Tiroir élargi à 440 px : en-tête sur fond relevé, liseré haut du résultat,
  pastille teintée « Victoire »/« Défaite », trois tuiles (K/D/A, âmes, durée),
  puis repères du match et compositions.
- Paramètres (remplace l'écran provisoire) : profil, langue (FR/EN, gardée en
  local et appliquée sans redémarrer), données, raccourcis, méthodologie,
  confidentialité.
- Suppression du profil. Critique : effacer depuis l'interface pendant qu'un
  import écrit laisserait le worker recréer des lignes. Décision : la commande
  passe par le worker, qui arrête la tâche en cours, attend sa fin, efface en
  un lot atomique (`forgetAccount`) puis prévient l'interface. Les matchs
  partagés avec un autre profil restent ; le cache `/v1/players/…` part, les
  références de population (anonymes) restent. Double confirmation qui nomme ce
  qui part, sans boîte modale bloquante ; le focus passe à la confirmation.
- « Vider le cache » efface `ref_cache` en entier : tout se retélécharge au
  besoin, les matchs ne bougent pas.
