# 08 — Graphiques au niveau de DPM

Demande (16/12) : garder la direction Précision (ADR 0008), mais des graphiques
« proches de DPM ». Ce document suit la méthode habituelle : constat, réflexion,
critique, décision, avant tout code.

## 1. Constat : ce que fait DPM

Étudié sur les visuels publiés par DPM (annonces de fonctions, pages esport).
Rien n'est repris tel quel : ni code, ni image, ni police.

- **Courbe de LP** : une ligne lissée, épaisse (≈ 3 px), dont la couleur change
  avec le palier traversé. L'axe vertical n'a pas de chiffres : l'emblème de
  chaque palier, et une ligne pointillée à la couleur du palier à sa limite ;
  des pointillés très fins marquent les divisions. Au-dessus, deux pastilles
  « 30 derniers jours ▲ 198 LP » et « 7 derniers jours ».
- **Radar de performance** : 8 à 9 axes gradués en percentile (0, 25, 50, 75,
  100), le joueur en polygone plein, la médiane des joueurs comparables en
  polygone pointillé. À côté, la liste des valeurs avec le rang du joueur.
- **Jauges** : un score 0–100 dans un anneau.
- **Tuiles** : un chiffre et un triangle ▲ ▼ coloré.

Ce qui fait l'effet « DPM » : des formes reconnaissables au premier coup d'œil
(un polygone, une courbe colorée par palier) et des logos à la place des
libellés. Nos graphiques actuels sont justes mais filaires : escalier de 1,5 px,
couleur unique, barres d'intervalle.

## 2. Réflexion

1. **Courbe de rang** (Vue d'ensemble). Reprendre le principe : trait épais
   coloré par palier, lignes de palier pointillées à sa couleur, emblèmes en axe,
   pastilles d'évolution sur 30 et 7 jours (en crans de sous-rang, Deadlock n'a
   pas de LP).
2. **Radar des repères** (vue Repères). Nos 10 statistiques sont déjà des
   percentiles 0–100 face aux joueurs du même héros et du même palier : c'est
   exactement l'échelle d'un radar. La médiane des joueurs vaut 50 par
   construction : un cercle pointillé à 50, comme le polygone pointillé de DPM.
3. **Jauges et tuiles** : à voir à l'étape suivante, après validation des deux
   premiers.

## 3. Critique

- **Lissage de la courbe de rang.** Un rang ne prend que des valeurs entières ;
  une spline peut dépasser et montrer un rang jamais atteint. On lisse avec une
  interpolation monotone (Fritsch-Carlson) : elle passe par chaque point et ne
  dépasse jamais les valeurs voisines. Le tracé reste honnête.
- **Couleurs de palier et ADR 0007** (« la couleur se mérite »). La couleur d'un
  palier n'est pas un jugement, c'est son identité dans le jeu, donnée par l'API
  (`/v1/assets/ranks`, champ `color`). Exception documentée : couleur de palier
  sur la courbe de rang uniquement. Jade et rose restent réservés aux résultats
  et aux signaux.
- **Contraste.** Plusieurs couleurs officielles sont trop sombres sur notre fond
  (Initiate #6A3E1E). WCAG 1.4.11 demande 3:1 pour un trait porteur
  d'information : la couleur est éclaircie vers le blanc jusqu'à 3:1 sur la
  surface, sans changer de teinte.
- **Radar : défauts connus.** L'aire dépend de l'ordre des axes et grossit au
  carré ; deux radars se comparent mal. Parades : ordre fixe et thématique
  (économie, combat, survie, précision, objectifs), pas d'aire chiffrée, le
  tableau reste juste en dessous avec les intervalles. Le radar sert à voir le
  profil d'un coup d'œil, le tableau à juger.
- **Incertitude.** Un polygone plein suggère une précision qu'on n'a pas. On
  trace aussi l'intervalle à 95 % de chaque axe en bande très claire, et seuls
  les sommets « Signal » prennent la couleur (jade au-dessus de 50, rose en
  dessous).
- **Accessibilité.** Chaque graphique garde un `aria-label` qui le résume ; les
  valeurs exactes sont dans le tableau. Pas d'animation.

## 4. Décision

- Courbe de rang : trait 2,5 px, monotone, coloré par palier ; limites de palier
  pointillées à leur couleur, divisions en pointillés fins ; emblèmes seuls en
  axe (nom en infobulle et dans le résumé) ; pastilles 30 j et 7 j en crans.
- Repères : radar 10 axes au-dessus du tableau, à côté des points forts et
  faibles ; cercle pointillé à 50 ; bande d'intervalle ; sommets colorés
  seulement s'ils sont des signaux.
- Couleurs de palier : `color` de l'API, éclaircie à 3:1, calcul pur testé.
- Étape suivante sur validation : tuiles ▲ ▼ et graphiques des autres vues.
