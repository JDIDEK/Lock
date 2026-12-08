# ADR 0002 : socle frontend minimal

Statut : accepté (08/12/2026)

## Contexte

Le cahier v2.1 liste React, Vite, Tailwind, TanStack Router, TanStack Query, React Aria, Zod, Drizzle. Avant de tout installer, on revérifie chaque dépendance contre deux critères : est-elle nécessaire dès maintenant, et existe-t-il plus simple ?

## Revue critique

| Dépendance | Verdict | Raison |
|---|---|---|
| React 19 + Vite + TypeScript strict | Gardé | Base de l'interface, aucune alternative plus simple pour une UI riche maîtrisée |
| Tailwind CSS 4 | Gardé | Tokens de design en variables CSS, aucun CSS mort en sortie |
| TanStack Router | **Retiré** | Une appli desktop n'a pas d'URL visible ni de lien partageable. Quatre vues et un tiroir : un état typé `view` et une pile d'historique (Alt+←) suffisent, en une cinquantaine de lignes testées. On le réintroduira seulement si la navigation se complique |
| TanStack Query | Reporté en L2 | Inutile tant qu'il n'y a ni réseau ni base |
| React Aria Components | Reporté | Ajouté au premier composant complexe (combobox, tableau triable), pas avant |
| Zod | Reporté en L2 | Sert à valider les réponses de l'API |
| ESLint + Prettier + plugins | **Remplacé par Biome** | Un seul outil (lint, format, règles d'accessibilité JSX), une seule dépendance, rapide |
| Polices | `@fontsource-variable/fraunces` et `@fontsource-variable/inter` | Woff2 variables sous OFL, embarquées dans le bundle, aucun appel réseau |
| Vitest | Gardé | Tests unitaires et tests par simulation statistique |

## Décision

Le socle L1 n'installe que ce qu'il utilise. Chaque nouvelle dépendance arrive avec la fonctionnalité qui en a besoin, et sa justification est ajoutée ici.
