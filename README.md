# LockIQ

Application de bureau gratuite et locale pour comprendre, explorer et améliorer ses performances sur Deadlock.

Nom de travail. Produit non officiel, sans affiliation avec Valve. Données fournies par [Deadlock API](https://deadlock-api.com).

Licence : MIT.

## Plateformes

- **Windows 10 et 11** : installeur `.exe`.
- **Linux x86_64** (Ubuntu 22.04, Debian 12 ou plus récent) : paquet `.deb` ou AppImage. Le `.deb` installe lui-même WebKitGTK 4.1.

Les deux sont construits et lancés (test de fumée) à chaque modification dans la CI.

Cartes NVIDIA sous Linux : si le pilote propriétaire est chargé, LockIQ désactive le rendu DMABUF de WebKitGTK (fenêtre blanche ou plantage « Error 71 » sinon). Pour garder le rendu par défaut, lancez l'appli avec `WEBKIT_DISABLE_DMABUF_RENDERER=0`.

## Installer et désinstaller sous Linux

Le paquet `.deb` est la voie recommandée sur Ubuntu et Debian : il ajoute LockIQ au menu des applications, avec son icône, et se retire entièrement.

```sh
# Installer (le nom de fichier peut varier selon la version)
sudo apt install ./LockIQ_0.1.0_amd64.deb

# Désinstaller l'application (binaire, entrée de menu, icônes)
sudo apt purge lock-iq

# Effacer aussi vos données locales (base, cache), pour repartir de zéro
rm -rf ~/.local/share/app.lockiq.desktop ~/.config/app.lockiq.desktop ~/.cache/app.lockiq.desktop
```

Les données restent après la désinstallation tant que la dernière commande n'est pas lancée : réinstaller retrouve alors l'historique importé.

L'AppImage est portable : elle se lance sans installation (`chmod +x` puis double-clic) mais ne s'ajoute pas au menu. Pour la retirer, supprimez le fichier, puis les mêmes dossiers de données.
