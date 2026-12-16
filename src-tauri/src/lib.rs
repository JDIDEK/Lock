mod db;
mod files;
mod platform;
mod smoke;
mod steam;
mod updater;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    platform::apply();
    smoke::arm_timeout();
    tauri::Builder::default()
        // Une seule instance : une deuxième ouverture ramène la fenêtre existante.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        // Taille et position restaurées, sans toucher à la visibilité : la fenêtre
        // reste cachée jusqu'au premier rendu (voir src/main.tsx).
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        - tauri_plugin_window_state::StateFlags::VISIBLE,
                )
                .build(),
        )
        // Boîtes de dialogue ouvertes côté Rust seulement (aucune permission JS) : src/files.rs.
        .plugin(tauri_plugin_dialog::init())
        // Mises à jour vérifiées côté Rust seulement (aucune permission JS) : src/updater.rs.
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Base locale dans le dossier de données de l'application, migrée à l'ouverture.
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = db::Db::open(&dir.join("lockiq.sqlite"))?;
            app.manage(db);
            updater::manage(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db::db_query,
            db::db_batch,
            steam::steam_login_users,
            files::export_file,
            files::import_lockiq,
            smoke::smoke_mode,
            smoke::smoke_report,
            updater::app_version,
            updater::update_check,
            updater::update_install
        ])
        .run(tauri::generate_context!())
        .expect("échec du lancement de LockIQ");
}
