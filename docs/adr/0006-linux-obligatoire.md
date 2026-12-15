# ADR 0006 : Linux au même niveau que Windows

Statut : accepté (14/12/2026). Remplace « Linux en P1 » de l'ADR 0001.

## Contexte

Josselin exige que l'appli fonctionne sous Linux autant que sous Windows. L'ADR 0001 avait repoussé Linux parce que le moteur de rendu y est WebKitGTK et non Chromium (WebView2) : deux moteurs, deux séries de défauts. Jusqu'ici, seule la partie Rust était compilée et testée sous Ubuntu dans la CI ; aucun paquet Linux n'était produit, et l'appli n'avait jamais été lancée sous Linux.

## Ce qu'il faut garantir

1. Un paquet qui s'installe sur les distributions courantes.
2. Une appli qui démarre réellement : fenêtre affichée, JavaScript exécuté, pont vers Rust, base SQLite migrée.
3. Les mêmes fonctions : détection des comptes Steam, import, vues.
4. Une preuve automatique à chaque modification, pas un test manuel de temps en temps.

## Options et critique

**Format des paquets.**

- `.deb` : format natif d'Ubuntu et Debian (Josselin est sous Ubuntu). Tauri y déclare lui-même les dépendances (WebKitGTK 4.1), installées par `apt`.
- AppImage : un seul fichier exécutable pour les autres distributions. Il embarque ses bibliothèques mais dépend de la glibc du système : il faut le construire sur le système le plus ancien qu'on veut couvrir ([documentation Tauri](https://v2.tauri.app/distribute/appimage/)).
- RPM et Flatpak : possibles, mais on ne livre que ce qu'on teste. Pas de machine Fedora pour le vérifier : écartés pour l'instant.

**Système de construction.** Tauri 2 exige WebKitGTK 4.1, présent à partir d'Ubuntu 22.04 et Debian 12. Construit sur Ubuntu 24.04, le binaire peut exiger une glibc plus récente que celle de 22.04 (2.35) et refuser de démarrer. On construit donc sur `ubuntu-22.04`.

**Prouver que l'appli démarre.** Compiler ne prouve pas que la fenêtre s'affiche : avec WebKitGTK, un écran blanc est le défaut typique. Options :

- Tests de bout en bout par WebDriver (`tauri-driver`) : lourd, une dépendance de plus, et inutile pour la question posée.
- **Test de fumée intégré** : lancé avec `LOCKIQ_SMOKE=1`, l'appli s'ouvre normalement, et le frontend, une fois rendu, exécute une vraie requête SQLite par le pont Rust et rapporte le résultat. L'appli quitte avec le code 0 si tout va bien, 1 en cas d'échec rapporté, 2 si rien n'arrive en 60 s (écran blanc, JavaScript bloqué). En CI sous Linux, il tourne dans un écran virtuel (`xvfb-run`), sur le paquet construit, et sous Windows aussi.
- Coût : quelques lignes, actives seulement avec la variable d'environnement. La commande ne sert à rien d'autre et ne lit rien de sensible.

**Cartes NVIDIA.** C'est le défaut Linux le plus fréquent des applis Tauri : fenêtre blanche ou plantage « Error 71 » sous Wayland, à cause du rendu DMABUF de WebKitGTK ([documentation Tauri](https://v2.tauri.app/develop/debug/linux-graphics/)). La documentation recommande d'abord `__NV_DISABLE_EXPLICIT_SYNC=1` (sans coût), puis `WEBKIT_DISABLE_DMABUF_RENDERER=1` (rendu plus lent), et met en garde contre une désactivation systématique.

- Tout désactiver pour tous : pénalise les autres cartes pour rien.
- Ne rien faire : l'appli peut être inutilisable sur une configuration très répandue.
- **Seulement si le pilote NVIDIA propriétaire est chargé** (`/proc/driver/nvidia/version` existe) **et que l'utilisateur n'a pas déjà fixé ces variables** : on pose les deux. Le rendu plus lent reste largement suffisant pour des tableaux et des graphes SVG. Limite : on ne peut pas le vérifier sans machine NVIDIA. C'est écrit ici et dans le README pour que le premier retour d'un utilisateur NVIDIA soit interprétable.

**Détection Steam.** Déjà prévue sous Linux (ADR 0005) : `~/.steam/steam`, `~/.local/share/Steam`, Flatpak. Il manque deux cas : `$XDG_DATA_HOME/Steam` quand cette variable déplace les données, et le paquet Snap de Steam (`~/snap/steam/common/.local/share/Steam`). On les ajoute, avec des tests sur une arborescence factice.

**Différences de rendu.** Polices : embarquées (Inter et Fraunces en woff2), donc identiques. Le reste (défilement, focus, boutons de souris « précédent / suivant ») se vérifie sur une capture réelle sous Linux, comparée à Windows.

## Décision

- Linux x86_64 au même niveau que Windows : `.deb` et AppImage, construits sur Ubuntu 22.04 dans la CI, sur chaque PR.
- Test de fumée `LOCKIQ_SMOKE=1` sur le paquet construit, sous Linux (écran virtuel) et sous Windows.
- Correctifs NVIDIA posés seulement si le pilote propriétaire est détecté et que l'utilisateur ne les a pas fixés.
- Détection Steam complétée (`XDG_DATA_HOME`, Snap).
- Données de l'appli dans `~/.local/share/app.lockiq.desktop/` (dossier standard donné par Tauri).
- Hors périmètre : ARM, RPM, Flatpak, signature des paquets Linux.

## Complément du 15/12/2026 : menu, icônes et désinstallation

**Constat.** Le `.deb` rangeait l'icône 256 px dans `hicolor/256x256@2`, un dossier absent du thème hicolor : le menu ne trouvait que les icônes 32 et 128 px, floues sur un écran HiDPI. Tauri déduit le dossier du nom de fichier (`128x128@2x.png`).

**Décision.** Icônes PNG aux tailles du thème (32, 48, 64, 128, 256, 512 px), sans suffixe `@2x`. La CI vérifie après installation l'entrée de menu (`desktop-file-validate`), la présence de chaque taille, puis que `apt purge lock-iq` ne laisse aucun fichier du paquet. Les données de l'utilisateur ne sont jamais supprimées par le paquet (règle Debian) : la commande est dans le README.
