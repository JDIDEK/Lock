# ADR 0007 : système visuel de la refonte

Statut : accepté (15/12/2026)

## Contexte

L'interface du MVP est juste mais plate : grands titres qui mangent la hauteur, nombres tous de même poids, portraits de 20 px, listes natives non stylées. josselin demande une interface au niveau des meilleurs outils de stats de jeux. Analyse complète dans `docs/06-refonte-interface.md`.

## Décision

- On reprend des outils de référence la **structure de lecture** (ligne à trois niveaux, bande de résultat, portraits de 32 px, groupes par jour, profil en tête, barre de filtres compacte), pas leur habillage.
- **La couleur se mérite** : jade ou rose seulement pour un fait (résultat d'un match) ou un écart dont l'intervalle exclut la référence. Pas de couleur par seuil fixe, pas de paliers S, A, B.
- Deux polices inchangées (Inter pour les données, Fraunces pour les titres et les chiffres clés). Deux tokens ajoutés : `faint` (#7f9188, texte tertiaire, ≥ 4,6:1 sur encre et surface) et `raised` (#22312d, survol et sélection).
- Contrôles natifs gardés et redessinés, contrôle segmenté en radios natives. Aucune nouvelle dépendance.
- Amende `docs/02-vue-meta.md` §8 : le mot « exploratoire » n'est plus répété sur chaque ligne. « Signal » reste écrit sur les lignes concernées, et la légende du tableau dit que les autres sont exploratoires.

## Conséquences

- Réalisation vue par vue (Matchs, Vue d'ensemble, Meta, Lab), chaque étape capturée dans l'appli réelle avant la suivante.
- Les composants communs (portrait, valeur empilée, contrôles) vivent dans `src/app/ui/`.
