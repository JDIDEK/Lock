// Fichiers choisis par l'utilisateur (docs/04-lab.md §6.2) : la boîte de dialogue
// native est ouverte ici. La webview envoie ou reçoit un contenu, jamais un
// chemin : elle ne peut pas écrire ni lire ailleurs que là où l'utilisateur l'a choisi.
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use serde::Deserialize;
use tauri_plugin_dialog::DialogExt;

/** Même plafond que src/lab/lockiq.ts. */
pub const LOCKIQ_MAX_BYTES: u64 = 64 * 1024;
const EXPORT_MAX_BYTES: usize = 8 * 1024 * 1024;
const NAME_MAX_CHARS: usize = 80;

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Lockiq,
    Csv,
}

impl Kind {
    fn extension(self) -> &'static str {
        match self {
            Kind::Lockiq => "lockiq",
            Kind::Csv => "csv",
        }
    }
    fn filter_name(self) -> &'static str {
        match self {
            Kind::Lockiq => "Requête LockIQ",
            Kind::Csv => "CSV",
        }
    }
}

/// Nom proposé sans séparateur de chemin ni caractère interdit sous Windows.
fn safe_file_name(suggested: &str, kind: Kind) -> String {
    let cleaned: String = suggested
        .chars()
        .filter(|c| !c.is_control() && !r#"<>:"/\|?*"#.contains(*c))
        .take(NAME_MAX_CHARS)
        .collect();
    let stem = cleaned.trim().trim_matches('.');
    let stem = if stem.is_empty() { "lockiq" } else { stem };
    format!("{stem}.{}", kind.extension())
}

/// Ajoute l'extension si l'utilisateur l'a retirée.
fn with_extension(path: PathBuf, kind: Kind) -> PathBuf {
    let ok = path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case(kind.extension()));
    if ok {
        path
    } else {
        let mut name = path.file_name().unwrap_or_default().to_os_string();
        name.push(".");
        name.push(kind.extension());
        path.with_file_name(name)
    }
}

/// Écriture atomique : fichier temporaire propre à cet export (créé en exclusif,
/// jamais un fichier existant), synchronisé, puis renommé sur la destination.
fn write_atomic(path: &Path, contents: &[u8]) -> std::io::Result<()> {
    let (tmp, mut file) = create_unique_tmp(path)?;
    let result = (|| {
        file.write_all(contents)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn create_unique_tmp(path: &Path) -> std::io::Result<(PathBuf, fs::File)> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    for attempt in 0..16u32 {
        let mut name = std::ffi::OsString::from(".");
        name.push(path.file_name().unwrap_or_default());
        name.push(format!(".{}-{stamp}-{attempt}.tmp", std::process::id()));
        let tmp = path.with_file_name(name);
        match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
        {
            Ok(file) => return Ok((tmp, file)),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(std::io::Error::new(
        std::io::ErrorKind::AlreadyExists,
        "aucun nom temporaire libre",
    ))
}

/// Lit un fichier .lockiq en refusant d'abord ce qui dépasse le plafond.
fn read_capped(path: &Path) -> Result<String, String> {
    let file = fs::File::open(path).map_err(|e| format!("io: {e}"))?;
    let len = file.metadata().map_err(|e| format!("io: {e}"))?.len();
    if len > LOCKIQ_MAX_BYTES {
        return Err("too_large".into());
    }
    let mut bytes = Vec::with_capacity(len as usize);
    // `take` protège aussi d'un fichier qui grossit entre-temps.
    file.take(LOCKIQ_MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("io: {e}"))?;
    if bytes.len() as u64 > LOCKIQ_MAX_BYTES {
        return Err("too_large".into());
    }
    String::from_utf8(bytes).map_err(|_| "not_utf8".into())
}

/// Demande où enregistrer, puis écrit. `false` si l'utilisateur annule.
#[tauri::command(async)]
pub fn export_file(
    app: tauri::AppHandle,
    kind: Kind,
    suggested_name: String,
    contents: String,
) -> Result<bool, String> {
    if contents.len() > EXPORT_MAX_BYTES {
        return Err("too_large".into());
    }
    let Some(chosen) = app
        .dialog()
        .file()
        .add_filter(kind.filter_name(), &[kind.extension()])
        .set_file_name(safe_file_name(&suggested_name, kind))
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = chosen.into_path().map_err(|e| format!("io: {e}"))?;
    write_atomic(&with_extension(path, kind), contents.as_bytes())
        .map_err(|e| format!("io: {e}"))?;
    Ok(true)
}

/// Demande un fichier .lockiq et renvoie son contenu. `None` si l'utilisateur annule.
#[tauri::command(async)]
pub fn import_lockiq(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let Some(chosen) = app
        .dialog()
        .file()
        .add_filter(Kind::Lockiq.filter_name(), &[Kind::Lockiq.extension()])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = chosen.into_path().map_err(|e| format!("io: {e}"))?;
    read_capped(&path).map(Some)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_nom_propose_ne_contient_ni_chemin_ni_caractere_interdit() {
        assert_eq!(
            safe_file_name("../../etc/passwd", Kind::Lockiq),
            "etcpasswd.lockiq"
        );
        assert_eq!(safe_file_name("C:\\a<b>|c?", Kind::Csv), "Cabc.csv");
        assert_eq!(safe_file_name("  ...  ", Kind::Csv), "lockiq.csv");
        assert_eq!(
            safe_file_name("Contre Haze", Kind::Lockiq),
            "Contre Haze.lockiq"
        );
        assert_eq!(safe_file_name(&"x".repeat(200), Kind::Csv).len(), 84);
    }

    #[test]
    fn l_extension_est_ajoutee_si_absente() {
        let p = with_extension(PathBuf::from("/tmp/requete"), Kind::Lockiq);
        assert_eq!(p, PathBuf::from("/tmp/requete.lockiq"));
        let p = with_extension(PathBuf::from("/tmp/r.CSV"), Kind::Csv);
        assert_eq!(p, PathBuf::from("/tmp/r.CSV"));
        let p = with_extension(PathBuf::from("/tmp/r.v2"), Kind::Csv);
        assert_eq!(p, PathBuf::from("/tmp/r.v2.csv"));
    }

    #[test]
    fn l_ecriture_remplace_sans_laisser_de_temporaire() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("q.lockiq");
        write_atomic(&path, b"ancien").unwrap();
        write_atomic(&path, b"nouveau").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "nouveau");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn un_fichier_tmp_existant_n_est_ni_ecrase_ni_supprime() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("q.lockiq");
        let theirs = dir.path().join("q.lockiq.tmp");
        fs::write(&theirs, "à quelqu'un d'autre").unwrap();
        write_atomic(&path, b"export").unwrap();
        assert_eq!(fs::read_to_string(&theirs).unwrap(), "à quelqu'un d'autre");
        assert_eq!(fs::read_to_string(&path).unwrap(), "export");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    }

    #[test]
    fn la_lecture_refuse_trop_gros_et_non_utf8() {
        let dir = tempfile::tempdir().unwrap();
        let big = dir.path().join("big.lockiq");
        fs::write(&big, vec![b' '; LOCKIQ_MAX_BYTES as usize + 1]).unwrap();
        assert_eq!(read_capped(&big).unwrap_err(), "too_large");
        let bin = dir.path().join("bin.lockiq");
        fs::write(&bin, [0xff, 0xfe, 0x00]).unwrap();
        assert_eq!(read_capped(&bin).unwrap_err(), "not_utf8");
        let ok = dir.path().join("ok.lockiq");
        fs::write(&ok, "{}").unwrap();
        assert_eq!(read_capped(&ok).unwrap(), "{}");
    }
}
