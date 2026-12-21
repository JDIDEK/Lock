# ADR 0009 : direction « Briefing »

Statut : accepté (21/12/2026). Prolonge l'ADR 0008 (palette, Geist) et remplace la composition « Observatoire » de docs/09 (grille de panneaux). Le principe de l'ADR 0007, « la couleur se mérite », reste entier.

## Contexte

L'interface de la v0.2.0 rangeait tout dans des panneaux de même poids. Chaque chiffre était juste, mais rien ne disait lequel lire en premier : il fallait parcourir l'écran pour savoir si l'on progresse. Les libellés en capitales mono de 11 px ajoutaient du bruit et passaient sous une taille de lecture confortable.

## Options

Trois compositions du même tableau de bord, avec les mêmes données, rendues puis comparées (captures dans `docs/captures/dashboard-*.webp`).

| | A, Registre | B, Cockpit | C, Briefing |
|---|---|---|---|
| Idée | Un journal des matchs, les tendances en marge | Un mur d'instruments, tout visible d'un coup | Une phrase de verdict, puis les preuves |
| Réponse à « est-ce que je progresse ? » | Après lecture des lignes | À recomposer entre six cadrans | Première ligne de l'écran |
| Densité | Forte, régulière | Très forte | Moyenne, décroissante vers le bas |
| À 1280 × 720 | Correct | Cadrans trop petits | Correct |
| Quand rien n'est concluant | Reste lisible | Cadrans vides ou gris | La phrase le dit |
| Risque | Ressemble à un historique de plus | Effet tableau de bord générique | Une phrase fausse serait très visible |

## Décision

**C**, avec deux emprunts : la rangée de matchs de A (dernière session, dix derniers) et les facettes de B, ramenées à une seule échelle.

- **La phrase** est composée à partir de résultats testés, jamais d'une impression. Un verbe coloré (« progresse », « mourez trop souvent ») renvoie à un test documenté dans docs/13 §3. Sans résultat net, la phrase le dit.
- **Le rail** est la signature graphique : une ligne, un trait pour la médiane des joueurs comparables, une bande pour l'intervalle, un point pour moi, un point creux pour la période d'avant. Une seule forme pour tous les percentiles, donc une seule chose à apprendre.
- **Des filets, pas de boîtes.** Les sections se séparent par un titre de 17 px, l'espace et un filet. Un fond n'apparaît que pour un contrôle, une couche posée au-dessus ou une ligne survolée.
- **L'illustration du héros** occupe l'en-tête de son dossier et du compte rendu. C'est la seule image décorative ; elle disparaît sans trou quand le réseau manque.
- **Une seule police.** Geist Mono est retirée : Geist a des chiffres tabulaires, et les libellés passent en bas de casse à 13 px. Rien ne descend sous 12 px.
- **Jamais la couleur seule.** Un écart favorable ou défavorable porte une flèche et un mot.

## Dépendances

- Retirée : `@fontsource-variable/geist-mono`.
- Ajoutées, en développement seulement : `@playwright/test` (parcours et images de référence dans un vrai navigateur) et `axe-core` (contrôle WCAG automatique). Rien de cela n'entre dans l'application livrée.
- Toujours ni routeur, ni bibliothèque de graphiques : les graphiques sont en SVG et en CSS.

## Conséquences

- La phrase dépend de la qualité des tests : toute évolution de la méthode doit repasser `src/analysis/*.test.ts` et `src/benchmarks/false-alarms.test.ts`.
- Les images de référence (`e2e/reference/`) sont à régénérer lors d'un changement visuel voulu : `pnpm e2e --grep @visuel --update-snapshots`.
- Les vues sont chargées à la demande ; une vue de plus n'alourdit pas le démarrage.
