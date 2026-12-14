# LockIQ

Application de bureau gratuite et locale pour comprendre, explorer et améliorer ses performances sur Deadlock.

Nom de travail. Produit non officiel, sans affiliation avec Valve. Données fournies par [Deadlock API](https://deadlock-api.com).

Licence : MIT.

## Plateformes

- **Windows 10 et 11** : installeur `.exe`.
- **Linux x86_64** (Ubuntu 22.04, Debian 12 ou plus récent) : paquet `.deb` ou AppImage. Le `.deb` installe lui-même WebKitGTK 4.1.

Les deux sont construits et lancés (test de fumée) à chaque modification dans la CI.

Cartes NVIDIA sous Linux : si le pilote propriétaire est chargé, LockIQ désactive le rendu DMABUF de WebKitGTK (fenêtre blanche ou plantage « Error 71 » sinon). Pour garder le rendu par défaut, lancez l'appli avec `WEBKIT_DISABLE_DMABUF_RENDERER=0`.
