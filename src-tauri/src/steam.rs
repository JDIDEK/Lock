//! Lecture des comptes Steam connus du PC (ADR 0005).
//!
//! On renvoie le texte brut de `config/loginusers.vdf` : l'interprétation, qui
//! écarte notamment l'identifiant de connexion `AccountName`, est faite et testée
//! côté TypeScript (src/domain/login-users.ts).

use std::path::{Path, PathBuf};

/// Garde-fou : le fichier réel fait quelques Ko.
const MAX_BYTES: u64 = 1_000_000;

/// Dossiers d'installation de Steam candidats, du plus probable au moins probable.
fn steam_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    #[cfg(windows)]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        if let Ok(key) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
            if let Ok(path) = key.get_value::<String, _>("SteamPath") {
                dirs.push(PathBuf::from(path));
            }
        }
        dirs.push(PathBuf::from("C:\\Program Files (x86)\\Steam"));
    }
    #[cfg(not(windows))]
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        let xdg = std::env::var_os("XDG_DATA_HOME").map(PathBuf::from);
        dirs.extend(unix_steam_dirs(&home, xdg.as_deref()));
    }
    dirs
}

/// Emplacements Linux (ADR 0005 et 0006) : lien standard, dossier de données
/// (déplaçable par `XDG_DATA_HOME`), Flatpak et Snap.
#[cfg_attr(windows, allow(dead_code))]
fn unix_steam_dirs(home: &Path, xdg_data_home: Option<&Path>) -> Vec<PathBuf> {
    let mut dirs = vec![home.join(".steam/steam")];
    // Une valeur relative est invalide selon la spécification XDG : on l'ignore.
    if let Some(xdg) = xdg_data_home.filter(|p| p.is_absolute()) {
        dirs.push(xdg.join("Steam"));
    }
    dirs.push(home.join(".local/share/Steam"));
    dirs.push(home.join(".var/app/com.valvesoftware.Steam/.local/share/Steam"));
    dirs.push(home.join("snap/steam/common/.local/share/Steam"));
    dirs
}

fn read_capped(path: &Path) -> Option<String> {
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > MAX_BYTES {
        return None;
    }
    std::fs::read_to_string(path).ok()
}

/// Contenus distincts des fichiers trouvés (un même dossier peut être atteint
/// par plusieurs chemins, par exemple via un lien symbolique sous Linux).
pub fn login_users_in(dirs: &[PathBuf]) -> Vec<String> {
    let mut seen = Vec::new();
    for dir in dirs {
        if let Some(text) = read_capped(&dir.join("config").join("loginusers.vdf")) {
            if !seen.contains(&text) {
                seen.push(text);
            }
        }
    }
    seen
}

#[tauri::command]
pub fn steam_login_users() -> Vec<String> {
    login_users_in(&steam_dirs())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lit_les_fichiers_trouves_sans_doublon() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        for dir in [a.path(), b.path()] {
            std::fs::create_dir_all(dir.join("config")).unwrap();
            std::fs::write(dir.join("config/loginusers.vdf"), "\"users\" {}").unwrap();
        }
        let missing = PathBuf::from("/chemin/absent");
        let found = login_users_in(&[a.path().into(), b.path().into(), missing]);
        assert_eq!(found, vec!["\"users\" {}".to_string()]);
    }

    #[test]
    fn trouve_les_installations_linux_y_compris_xdg_flatpak_et_snap() {
        let home = tempfile::tempdir().unwrap();
        let xdg = tempfile::tempdir().unwrap();
        let installs = [
            xdg.path().join("Steam"),
            home.path()
                .join(".var/app/com.valvesoftware.Steam/.local/share/Steam"),
            home.path().join("snap/steam/common/.local/share/Steam"),
        ];
        for (i, dir) in installs.iter().enumerate() {
            std::fs::create_dir_all(dir.join("config")).unwrap();
            std::fs::write(
                dir.join("config/loginusers.vdf"),
                format!("\"users\" {{ {i} }}"),
            )
            .unwrap();
        }
        let found = login_users_in(&unix_steam_dirs(home.path(), Some(xdg.path())));
        assert_eq!(found.len(), 3);
        // XDG_DATA_HOME relatif : ignoré.
        let relative = unix_steam_dirs(home.path(), Some(Path::new("relatif")));
        assert!(!relative.iter().any(|d| d.starts_with("relatif")));
    }

    #[test]
    fn ignore_un_fichier_demesure() {
        let a = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(a.path().join("config")).unwrap();
        let big = vec![b'a'; (MAX_BYTES + 1) as usize];
        std::fs::write(a.path().join("config/loginusers.vdf"), big).unwrap();
        assert!(login_users_in(&[a.path().into()]).is_empty());
    }
}
