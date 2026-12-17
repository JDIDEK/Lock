# Mises à jour proposées automatiquement

Demande de josselin (16/12) : « que les mises à jour soient proposées
automatiquement aux futurs utilisateurs ». Cadrage avant le code.

## 1. Réflexion

Tauri 2 fournit un module de mise à jour officiel (`tauri-plugin-updater`).
Au lancement, l'application lit un petit fichier `latest.json` publié avec
chaque version sur GitHub Releases, compare les numéros de version, puis
télécharge l'installeur et vérifie sa **signature** avant de l'exécuter. La
signature (clé minisign, distincte de la signature de code Windows) garantit
que la mise à jour vient bien de nous : sans elle, quiconque contrôlerait le
téléchargement pourrait installer n'importe quoi chez les testeurs.

## 2. Critique

- **Dépôt privé** : les fichiers d'une version privée ne se téléchargent pas
  sans compte GitHub. Il faut un dépôt public, ce qui est déjà prévu pour une
  application libre (licence MIT, SignPath Foundation).
- **Clé de signature** : si elle est perdue, plus aucune mise à jour ne sera
  acceptée par les versions installées, il faudra les réinstaller à la main.
  Elle doit avoir une copie de sauvegarde hors de GitHub. Elle ne va jamais
  dans le dépôt.
- **Linux .deb** : la documentation en ligne ne cite que l'AppImage, mais le
  code du module (2.14) installe aussi un paquet .deb, via `pkexec dpkg -i` :
  une fenêtre système demande le mot de passe. On l'accepte : c'est le même
  geste qu'une installation par apt, et la signature est vérifiée avant.
  Le fichier `latest.json` porte une entrée par format
  (`linux-x86_64-deb`, `linux-x86_64-appimage`, `windows-x86_64-nsis`).
- **Retour en arrière** : la réponse `latest.json` n'est pas signée, seul
  l'installeur l'est. Quelqu'un capable de servir une fausse réponse pourrait
  annoncer une version ancienne mais authentique. L'option
  `requireSignedVersion` lie la signature au numéro de version : activée dès
  la première version, elle ne coûte rien.
- **Vie privée** : la vérification contacte github.com au lancement. On le
  dit dans les Paramètres, et on ne vérifie pas plus d'une fois par lancement.
- **Interruption** : jamais de mise à jour imposée ni silencieuse. L'utilisateur
  voit la version et les notes, choisit « Installer » ou « Plus tard ».
  Sous Windows, l'installeur se ferme et relance l'application lui-même.

## 3. Décision

1. `tauri-plugin-updater` appelé **côté Rust seulement** (aucune permission
   JavaScript), comme les boîtes de dialogue : deux commandes,
   `update_check` et `update_install`.
2. Clé publique dans `tauri.conf.json`. Tant qu'elle est vide, la
   vérification est désactivée (aucune requête).
3. Point d'accès :
   `https://github.com/JDIDEK/Lock/releases/latest/download/latest.json`.
4. Publication : workflow `release.yml` déclenché par un tag `v*`, qui
   construit Windows (NSIS) et Linux (AppImage, .deb), signe les artefacts
   avec le secret `TAURI_SIGNING_PRIVATE_KEY` et crée une version GitHub en
   **brouillon**. La rendre publique reste un geste manuel de josselin.
5. Interface : au lancement, si une version plus récente existe, un bandeau
   discret dans la barre latérale (« Version 0.2.0 disponible ») ouvre le
   détail : notes, « Installer et redémarrer », « Plus tard ». Dans les
   Paramètres : version installée et « Rechercher une mise à jour ».

## Clé de signature (16/12)

Clé publique minisign `B2DC6D1519F8BE86`, générée par josselin sur son PC et
inscrite dans `plugins.updater.pubkey`. La clé privée et son mot de passe ne
vivent que sur son PC et dans les secrets GitHub `TAURI_SIGNING_PRIVATE_KEY` et
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. La vérification au lancement est donc
active ; tant que le dépôt est privé, `latest.json` répond 404 et la recherche
échoue sans bruit (seule la section Paramètres l'indique).

## Tag SemVer automatique sur merge de PR

Le workflow `.github/workflows/auto-tag.yml` s'exécute à chaque PR fusionnée sur
`main` :

- Il détermine l'incrément via les labels GitHub de la PR (`skip-release` >
  `major` > `minor` > `patch`), avec détection automatique en secours sur le
  titre, le corps et la branche (`!:` / `BREAKING CHANGE` → `major`, `feat:` /
  `feat/` → `minor`, sinon `patch`).
- `scripts/auto-version.mjs` met à jour `package.json`, `src-tauri/tauri.conf.json`,
  `src-tauri/Cargo.toml` et `src-tauri/Cargo.lock`, puis crée le commit
  `chore(release): vX.Y.Z` et le tag annoté `vX.Y.Z`.
- Il enchaîne directement sur `.github/workflows/release.yml` (`workflow_call`)
  pour construire et signer les artefacts Windows et Linux en brouillon.

