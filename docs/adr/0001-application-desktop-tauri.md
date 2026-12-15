# ADR 0001 : application de bureau avec Tauri 2

Statut : accepté (08/12/2026)

## Contexte

LockIQ est une application PC. L'objectif premier est une interface extrêmement fluide. Les données viennent d'une API tierce et restent sur la machine de l'utilisateur.

## Options étudiées

| Option | Pour | Contre |
|---|---|---|
| Tauri 2 + webview système | Installeur de quelques Mo, mémoire faible, appels HTTP natifs (pas de CORS), plugins officiels (SQLite, updater) | Rendu WebView2 sous Windows, WebKitGTK sous Linux : deux moteurs à tester |
| Electron | Chromium identique partout, écosystème énorme | Environ 100 Mo d'installeur, mémoire élevée, mises à jour de sécurité de Chromium à suivre |
| Natif (WinUI, Qt) | Performance maximale | Pas de réutilisation des compétences web, accessibilité et graphiques à refaire, pas de Linux simple pour WinUI |

## Critique

- Le surcoût de Tauri, c'est le Rust. On le contient : le natif ne contient que le shell, la détection des comptes Steam et les plugins officiels. Toute la logique métier est en TypeScript.
- WebView2 est un Chromium à jour sous Windows : aucune limite pratique pour notre usage. Le risque est sur Linux (WebKitGTK), d'où Linux en P1 avec des budgets mesurés séparément.  *Révisé par l’ADR 0006 : Linux au même niveau que Windows.*

## Décision

Tauri 2, Windows 10/11 x64 d'abord. Fenêtre créée cachée, affichée après le premier rendu, fond Ink natif. Plugins dès le socle : `window-state` (taille et position restaurées) et `single-instance`.
