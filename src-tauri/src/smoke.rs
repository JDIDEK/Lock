//! Test de fumée (ADR 0006) : avec `LOCKIQ_SMOKE=1`, l'appli démarre normalement,
//! le frontend vérifie la chaîne complète (rendu, pont, base migrée) et rapporte
//! le résultat ; l'appli quitte alors avec 0 (succès), 1 (échec rapporté) ou
//! 2 (rien reçu à temps : écran blanc, JavaScript bloqué). Inactif sinon.

use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(60);

pub fn enabled() -> bool {
    std::env::var("LOCKIQ_SMOKE").is_ok_and(|v| v == "1")
}

/// À appeler au démarrage : garde-fou si le frontend ne rapporte jamais rien.
pub fn arm_timeout() {
    if enabled() {
        std::thread::spawn(|| {
            std::thread::sleep(TIMEOUT);
            eprintln!(
                "LOCKIQ_SMOKE échec : aucun rapport du frontend en {}s",
                TIMEOUT.as_secs()
            );
            std::process::exit(2);
        });
    }
}

#[tauri::command]
pub fn smoke_mode() -> bool {
    enabled()
}

#[tauri::command]
pub fn smoke_report(app: tauri::AppHandle, ok: bool, detail: String) {
    if !enabled() {
        return;
    }
    println!(
        "LOCKIQ_SMOKE {} : {detail}",
        if ok { "ok" } else { "échec" }
    );
    app.exit(if ok { 0 } else { 1 });
}
