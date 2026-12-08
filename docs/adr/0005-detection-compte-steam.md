# ADR 0005 : détection des comptes Steam du PC

Statut : accepté (08/12/2026).

## Contexte

Premier lancement (cahier §07) : l'utilisateur ne doit pas avoir à chercher son SteamID. Le client Steam garde la liste des comptes connectés sur la machine dans `config/loginusers.vdf`, au format texte KeyValues de Valve : une entrée par compte, indexée par le SteamID64, avec `PersonaName`, `MostRecent` (ou `mostrecent`, la casse varie selon les versions), `Timestamp`, mais aussi `AccountName`, l'identifiant de connexion.

## Options

1. **Lire `loginusers.vdf`** localement.
2. Interroger l'API Steam Web : exige une clé API, et ne connaît pas les comptes du PC.
3. Ne rien détecter : saisie manuelle seule (état actuel du lot L2).

## Critique

- Le fichier n'est pas documenté par Valve : son format peut changer. La détection est donc un **raccourci**, jamais le seul chemin : la saisie manuelle reste toujours affichée.
- `AccountName` est l'identifiant de connexion Steam : une donnée sensible qu'on n'a aucune raison de lire. Le parseur ne garde que SteamID64, pseudo, indicateur « plus récent » et date ; `AccountName` n'est ni conservé, ni journalisé, ni transmis au frontend.
- Trouver le dossier Steam : sous Windows, l'emplacement est dans le registre (`HKCU\Software\Valve\Steam\SteamPath`) ; un chemin codé en dur (`C:\Program Files (x86)\Steam`) rate les installations sur un autre disque. Sous Linux : `~/.steam/steam`, `~/.local/share/Steam` et l'installation Flatpak.
- Un compte présent dans le fichier n'a pas forcément joué à Deadlock. On ne le sait qu'en interrogeant l'historique : l'appli propose le compte le plus récent, l'utilisateur confirme.

## Décision

- Côté Rust, une commande `steam_login_users` : trouve le ou les fichiers, les lit (taille plafonnée à 1 Mo), et renvoie leur texte brut. Aucune interprétation côté Rust, conformément à l'ADR 0001.
- Côté TypeScript, un parseur KeyValues minimal et testé, qui ne retient que les champs utiles et convertit le SteamID64 en Account ID (`src/domain/steam-id.ts`).
- Interface : si des comptes sont trouvés, ils sont proposés en tête (le plus récent en premier, pré-sélectionné), avec la saisie manuelle en dessous. Rien n'est importé sans un clic.
- Dépendance : `winreg` (Windows seulement), pour lire le registre. Pas de bibliothèque VDF : le format utile tient en une cinquantaine de lignes testées.

## Trous de couverture (constat du premier test réel)

Sur le PC de josselin, 94 matchs sur 285 n'ont ni composition ni objets, sans aucune erreur. Mesure sur un autre compte (20 matchs tirés par trimestre) : la base de métadonnées de l'API ne contient presque rien avant octobre 2024 (2 à 3 matchs sur 20), puis 17 à 20 sur 20. L'absence dépend de la date, pas du résultat : pour les analyses, c'est un manque « au hasard conditionnellement à la période ». Décision : l'écran de couverture distingue « indisponible dans l'API » de « pas encore importé », et les analyses qui demandent la composition indiquent la période réellement couverte.
