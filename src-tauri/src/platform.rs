//! Réglages propres à une plateforme, appliqués avant la création de la webview.

/// Cartes NVIDIA sous Linux (ADR 0006) : le rendu DMABUF de WebKitGTK donne une
/// fenêtre blanche ou un plantage « Error 71 » sous Wayland. On pose les deux
/// contournements documentés par Tauri, seulement si le pilote propriétaire est
/// chargé et sans écraser un choix de l'utilisateur.
#[cfg(target_os = "linux")]
pub fn apply() {
    if !std::path::Path::new("/proc/driver/nvidia/version").exists() {
        return;
    }
    for (key, value) in [
        ("__NV_DISABLE_EXPLICIT_SYNC", "1"),
        ("WEBKIT_DISABLE_DMABUF_RENDERER", "1"),
    ] {
        if std::env::var_os(key).is_none() {
            // Appelé au tout début de `run`, avant tout autre fil d'exécution
            // (en édition 2024, `set_var` devient `unsafe` pour cette raison).
            std::env::set_var(key, value);
        }
    }
}

#[cfg(not(target_os = "linux"))]
pub fn apply() {}
