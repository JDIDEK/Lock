# LockIQ

Application de bureau gratuite et locale pour comprendre, explorer et améliorer ses performances sur Deadlock.

Nom de travail. Produit non officiel, sans affiliation avec Valve. Données fournies par [Deadlock API](https://deadlock-api.com).

Licence : MIT.

## Ce que fait LockIQ

- **Vue d'ensemble** : une phrase dit où vous en êtes, puis les preuves.
- **Coach** : trois priorités au plus, calculées sur votre machine, avec leur référence, leur effectif et leur incertitude. Quand rien n'est solide, il le dit.
- **Progression, Sessions, Repères** : votre jeu face aux joueurs du même héros, du même rang et du même mois.
- **Matchs** : historique et compte rendu de chaque partie.
- **Héros, Meta, Objets** : ce qui marche pour vous, comparé à une population de référence.
- **Data Lab** : vos propres questions, enregistrées et partageables (`.lockiq`, CSV).

Tout est stocké localement. Pas de compte, pas de serveur, pas de télémétrie, aucun accès à la mémoire du jeu. Les calculs et leurs limites sont décrits dans [docs/13](docs/13-evolution-majeure.md) et [docs/01](docs/01-methodologie-statistique.md).

## Plateformes

- **Windows 10 et 11** : installeur `.exe`.
- **Linux x86_64** (Ubuntu 22.04, Debian 12 ou plus récent) : paquet `.deb` ou AppImage. Le `.deb` installe lui-même WebKitGTK 4.1.

Les deux sont construits et lancés (test de fumée) à chaque modification dans la CI.

Cartes NVIDIA sous Linux : si le pilote propriétaire est chargé, LockIQ désactive le rendu DMABUF de WebKitGTK (fenêtre blanche ou plantage « Error 71 » sinon). Pour garder le rendu par défaut, lancez l'appli avec `WEBKIT_DISABLE_DMABUF_RENDERER=0`.

## Installer et désinstaller sous Linux

Le paquet `.deb` est la voie recommandée sur Ubuntu et Debian : il ajoute LockIQ au menu des applications, avec son icône, et se retire entièrement.

```sh
# Installer (le nom de fichier peut varier selon la version)
sudo apt install ./LockIQ_0.2.0_amd64.deb

# Désinstaller l'application (binaire, entrée de menu, icônes)
sudo apt purge lock-iq

# Effacer aussi vos données locales (base, cache), pour repartir de zéro
rm -rf ~/.local/share/app.lockiq.desktop ~/.config/app.lockiq.desktop ~/.cache/app.lockiq.desktop
```

Les données restent après la désinstallation tant que la dernière commande n'est pas lancée : réinstaller retrouve alors l'historique importé.

L'AppImage est portable : elle se lance sans installation (`chmod +x` puis double-clic) mais ne s'ajoute pas au menu. Pour la retirer, supprimez le fichier, puis les mêmes dossiers de données.

## Développer

Node 22 ou plus récent et pnpm. Pour l'application native, Rust et les [prérequis de Tauri](https://tauri.app/start/prerequisites/).

```sh
pnpm install
pnpm tauri dev        # l'application
pnpm dev:web          # la même interface dans un navigateur, base SQLite dans .dev-data/
```

`pnpm dev:web` ouvre `http://localhost:1420/?db=nom` : chaque nom a sa propre base, créée avec les vraies migrations. « Essayer le mode démo » remplit un profil de démonstration sans réseau.

```sh
pnpm typecheck && pnpm lint && pnpm test
pnpm build && pnpm e2e                                        # parcours, WCAG, images de référence
pnpm e2e --grep @visuel --update-snapshots                    # après un changement visuel voulu
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

Mesures : `node dev/bench-db.mts` crée des bases de 0 à 10 000 matchs, puis `node dev/bench.cjs <url>` ouvre chaque vue sur le build de production.

## Construire les installeurs

```sh
pnpm tauri build --bundles deb --config '{"bundle":{"createUpdaterArtifacts":false}}'   # Linux
pnpm tauri build --bundles nsis --config '{"bundle":{"createUpdaterArtifacts":false}}'  # Windows
```

Les fichiers arrivent dans `src-tauri/target/release/bundle/`. Les versions publiées et leurs mises à jour signées passent par la CI (docs/11).
