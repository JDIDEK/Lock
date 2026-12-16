# ADR 0008 : direction artistique « Précision »

Statut : accepté (16/12/2026). Remplace la partie polices et couleurs de l'ADR 0007 et du cahier v2.1 (§04).

## Contexte

Après la première étape de la refonte (PR 8), josselin juge la direction artistique mauvaise et les polices laides. Le constat est fondé : Fraunces est une serif éditoriale, faite pour un magazine, pas pour un outil d'analyse. Associée à Inter, la police par défaut d'innombrables interfaces, elle donnait un rendu de modèle générique. La palette encre et jade, peu contrastée entre ses tons, manquait d'énergie.

## Options rendues

Trois directions complètes, rendues sur la vraie vue Matchs (captures dans `lockiq/refonte/da-*.png`), toutes sous licence OFL et embarquées :

- **A, Précision** : graphite neutre, Geist pour tout, Geist Mono pour les libellés.
- **B, Noir art déco** : encre chaude et laiton, Big Shoulders Display et Barlow, inspirée de l'univers du jeu.
- **C, Esport** : bleu nuit, victoire bleue et défaite rouge, Archivo seule (étroite pour les titres).

## Décision

josselin a choisi **A**.

- **Polices** : Geist (interface et données, chiffres tabulaires) et Geist Mono (libellés de colonnes et de champs, 11 px, capitales, espacement de 0,02 em). Deux familles, conformes à la règle des deux polices. Titres en Geist semi-gras, espacement de −0,035 em.
- **Palette** (contrastes WCAG 2.2 mesurés par script) :

| Token | Valeur | Rôle | Contraste |
|---|---|---|---|
| ink | #0c0d0f | fond | |
| surface | #141518 | barre latérale, tiroir | |
| raised | #1c1d21 | survol, sélection | |
| border | #25272c | séparateurs décoratifs | |
| border-strong | #6b6f79 | contours de composants | 3,6:1 sur surface |
| ivory | #ededef | texte | 16,6:1 sur encre |
| muted | #9a9ca3 | texte secondaire | 7,1:1 sur encre |
| faint | #7f818a | texte tertiaire, jamais sur raised | 5,0:1 sur encre, 4,7:1 sur surface |
| jade | #4fcf98 | victoire, écart favorable | 9,9:1 sur encre |
| rose | #ff6b6b | défaite, écart défavorable | 7,0:1 sur encre |
| copper | #f5b544 | attente, avertissement | 10,7:1 sur encre |

- Les noms de tokens restent (`jade`, `rose`…) pour ne pas toucher chaque composant. Ils désignent désormais un rôle, pas une teinte exacte.
- Le reste de l'ADR 0007 tient : structure de lecture, « la couleur se mérite », contrôles natifs redessinés.

## Conséquences

- `@fontsource-variable/fraunces` et `@fontsource-variable/inter` sont retirés, `@fontsource-variable/geist` et `@fontsource-variable/geist-mono` ajoutés.
- Vert et rouge restent difficiles à distinguer pour une partie des daltoniens. Le résultat est donc toujours écrit en toutes lettres, et la bande de couleur n'est qu'un renfort.
