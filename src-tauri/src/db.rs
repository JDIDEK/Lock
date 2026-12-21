//! Accès à la base SQLite locale (ADR 0004 §1).
//!
//! Une seule connexion, protégée par un verrou : une transaction ne peut jamais
//! être éclatée sur plusieurs connexions. Deux opérations sont exposées au
//! frontend, au format attendu par le pilote `sqlite-proxy` de Drizzle :
//! une requête isolée, et un lot exécuté dans une transaction (tout ou rien).

use std::path::Path;
use std::sync::{Arc, Mutex};

use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::{params_from_iter, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;

/// Migrations générées par drizzle-kit, dans l'ordre. `PRAGMA user_version`
/// mémorise combien ont été appliquées.
const MIGRATIONS: &[(&str, &str)] = &[
    ("0000_init", include_str!("../migrations/0000_init.sql")),
    (
        "0001_saved_query",
        include_str!("../migrations/0001_saved_query.sql"),
    ),
    (
        "0002_last_sync",
        include_str!("../migrations/0002_last_sync.sql"),
    ),
    (
        "0003_match_timeline",
        include_str!("../migrations/0003_match_timeline.sql"),
    ),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Method {
    /// Toutes les lignes.
    All,
    /// Première ligne seulement.
    Get,
    /// Toutes les lignes, sans noms de colonnes (identique à `All` ici).
    Values,
    /// Aucune ligne attendue.
    Run,
}

#[derive(Debug, Deserialize)]
pub struct Query {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<JsonValue>,
    pub method: Method,
}

/// Lignes en tableaux positionnels, comme l'attend `sqlite-proxy`.
/// Pour `Get`, `rows` contient au plus une ligne ; le frontend la déballe.
#[derive(Debug, Serialize, PartialEq)]
pub struct QueryResult {
    pub rows: Vec<Vec<JsonValue>>,
}

#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
}

impl Db {
    /// Ouvre (ou crée) la base, règle la connexion et applique les migrations.
    /// Une copie cohérente est faite avant toute migration d'une base existante.
    pub fn open(path: &Path) -> Result<Self, String> {
        let existed = path.exists();
        let conn = Connection::open(path).map_err(|e| e.to_string())?;
        configure(&conn)?;
        if existed && pending_migrations(&conn)? > 0 {
            let backup = path.with_extension(format!("sqlite.bak-v{}", user_version(&conn)?));
            backup_into(&conn, &backup)?;
        }
        migrate(&conn)?;
        Ok(Self::from_connection(conn))
    }

    /// Base en mémoire, pour les tests.
    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
        configure(&conn)?;
        migrate(&conn)?;
        Ok(Self::from_connection(conn))
    }

    fn from_connection(conn: Connection) -> Self {
        Self {
            conn: Arc::new(Mutex::new(conn)),
        }
    }

    /// Requête isolée. Les commandes de transaction sont refusées : une transaction
    /// ouverte ici engloberait les requêtes concurrentes des autres écrans.
    /// L'écriture atomique passe uniquement par `batch`.
    pub fn query(&self, query: &Query) -> Result<QueryResult, String> {
        if is_transaction_control(&query.sql) {
            return Err("transaction refusée hors lot : utiliser db_batch".into());
        }
        let conn = self.lock()?;
        run(&conn, query)
    }

    /// Exécute le lot dans une transaction : à la première erreur, rien n'est écrit.
    pub fn batch(&self, queries: &[Query]) -> Result<Vec<QueryResult>, String> {
        let mut conn = self.lock()?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut results = Vec::with_capacity(queries.len());
        for (i, query) in queries.iter().enumerate() {
            // En cas d'erreur, `tx` est abandonnée : rusqlite annule la transaction.
            results.push(run(&tx, query).map_err(|e| format!("requête {i} du lot : {e}"))?);
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(results)
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>, String> {
        self.conn
            .lock()
            .map_err(|_| "connexion à la base inutilisable après une erreur grave".to_string())
    }
}

fn is_transaction_control(sql: &str) -> bool {
    let first = sql
        .trim_start()
        .split(|c: char| !c.is_ascii_alphabetic())
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    matches!(
        first.as_str(),
        "begin" | "commit" | "end" | "rollback" | "savepoint" | "release"
    )
}

fn configure(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 5000;",
    )
    .map_err(|e| e.to_string())
}

fn user_version(conn: &Connection) -> Result<usize, String> {
    conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
        .map(|v| v as usize)
        .map_err(|e| e.to_string())
}

fn pending_migrations(conn: &Connection) -> Result<usize, String> {
    let applied = user_version(conn)?;
    if applied > MIGRATIONS.len() {
        return Err(format!(
            "la base a été créée par une version plus récente de LockIQ (schéma {applied}, cette version connaît {})",
            MIGRATIONS.len()
        ));
    }
    Ok(MIGRATIONS.len() - applied)
}

/// `VACUUM INTO` produit une copie cohérente, même en mode WAL.
fn backup_into(conn: &Connection, target: &Path) -> Result<(), String> {
    if target.exists() {
        std::fs::remove_file(target).map_err(|e| e.to_string())?;
    }
    let target = target
        .to_str()
        .ok_or_else(|| "chemin de sauvegarde non UTF-8".to_string())?;
    conn.execute("VACUUM INTO ?1", [target])
        .map(|_| ())
        .map_err(|e| format!("sauvegarde avant migration impossible : {e}"))
}

/// Chaque migration et la mise à jour de `user_version` vont dans la même transaction.
fn migrate(conn: &Connection) -> Result<(), String> {
    pending_migrations(conn)?;
    let applied = user_version(conn)?;
    for (index, (tag, sql)) in MIGRATIONS.iter().enumerate().skip(applied) {
        let script = format!(
            "BEGIN;\n{sql}\nPRAGMA user_version = {};\nCOMMIT;",
            index + 1
        );
        if let Err(e) = conn.execute_batch(&script) {
            let _ = conn.execute_batch("ROLLBACK;");
            return Err(format!("migration {tag} : {e}"));
        }
    }
    Ok(())
}

fn to_sql(value: &JsonValue) -> Result<SqlValue, String> {
    Ok(match value {
        JsonValue::Null => SqlValue::Null,
        JsonValue::Bool(b) => SqlValue::Integer(i64::from(*b)),
        JsonValue::Number(n) => match n.as_i64() {
            Some(i) => SqlValue::Integer(i),
            None => SqlValue::Real(
                n.as_f64()
                    .ok_or_else(|| format!("nombre non représentable : {n}"))?,
            ),
        },
        JsonValue::String(s) => SqlValue::Text(s.clone()),
        JsonValue::Array(_) | JsonValue::Object(_) => {
            return Err("paramètre composite refusé : sérialiser en JSON avant l'envoi".into())
        }
    })
}

fn to_json(value: ValueRef<'_>) -> Result<JsonValue, String> {
    Ok(match value {
        ValueRef::Null => JsonValue::Null,
        ValueRef::Integer(i) => JsonValue::from(i),
        ValueRef::Real(f) => serde_json::Number::from_f64(f)
            .map(JsonValue::Number)
            .unwrap_or(JsonValue::Null),
        ValueRef::Text(t) => JsonValue::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(_) => return Err("colonne BLOB non prise en charge".into()),
    })
}

fn run(conn: &Connection, query: &Query) -> Result<QueryResult, String> {
    let params = query
        .params
        .iter()
        .map(to_sql)
        .collect::<Result<Vec<_>, _>>()?;
    let mut stmt = conn.prepare_cached(&query.sql).map_err(|e| e.to_string())?;
    if query.method == Method::Run {
        stmt.execute(params_from_iter(params))
            .map_err(|e| e.to_string())?;
        return Ok(QueryResult { rows: Vec::new() });
    }
    let width = stmt.column_count();
    let mut rows_iter = stmt
        .query(params_from_iter(params))
        .map_err(|e| e.to_string())?;
    let mut rows = Vec::new();
    while let Some(row) = rows_iter.next().map_err(|e| e.to_string())? {
        let mut values = Vec::with_capacity(width);
        for i in 0..width {
            values.push(to_json(row.get_ref(i).map_err(|e| e.to_string())?)?);
        }
        rows.push(values);
        if query.method == Method::Get {
            break;
        }
    }
    Ok(QueryResult { rows })
}

#[tauri::command]
pub async fn db_query(db: tauri::State<'_, Db>, query: Query) -> Result<QueryResult, String> {
    let db = db.inner().clone();
    tauri::async_runtime::spawn_blocking(move || db.query(&query))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn db_batch(
    db: tauri::State<'_, Db>,
    queries: Vec<Query>,
) -> Result<Vec<QueryResult>, String> {
    let db = db.inner().clone();
    tauri::async_runtime::spawn_blocking(move || db.batch(&queries))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn q(sql: &str, params: Vec<JsonValue>, method: Method) -> Query {
        Query {
            sql: sql.into(),
            params,
            method,
        }
    }

    fn count(db: &Db, table: &str) -> i64 {
        let r = db
            .query(&q(
                &format!("select count(*) from {table}"),
                vec![],
                Method::Get,
            ))
            .unwrap();
        r.rows[0][0].as_i64().unwrap()
    }

    #[test]
    fn migrations_listees_correspondent_au_journal_drizzle() {
        let journal: JsonValue =
            serde_json::from_str(include_str!("../migrations/meta/_journal.json")).unwrap();
        let tags: Vec<&str> = journal["entries"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["tag"].as_str().unwrap())
            .collect();
        let listed: Vec<&str> = MIGRATIONS.iter().map(|(t, _)| *t).collect();
        assert_eq!(tags, listed, "ajouter la nouvelle migration à MIGRATIONS");
    }

    #[test]
    fn le_schema_est_cree_et_versionne() {
        let db = Db::open_in_memory().unwrap();
        let conn = db.lock().unwrap();
        assert_eq!(user_version(&conn).unwrap(), MIGRATIONS.len());
        assert_eq!(pending_migrations(&conn).unwrap(), 0);
    }

    #[test]
    fn un_lot_en_erreur_n_ecrit_rien() {
        let db = Db::open_in_memory().unwrap();
        let insert = "insert into account (account_id, added_at) values (?, ?)";
        let err = db
            .batch(&[
                q(insert, vec![json!(1), json!(100)], Method::Run),
                q(insert, vec![json!(2), json!(100)], Method::Run),
                // Clé primaire en double : le lot entier doit être annulé.
                q(insert, vec![json!(1), json!(100)], Method::Run),
            ])
            .unwrap_err();
        assert!(err.contains("requête 2 du lot"), "{err}");
        assert_eq!(count(&db, "account"), 0);
    }

    #[test]
    fn un_lot_valide_est_ecrit_en_entier() {
        let db = Db::open_in_memory().unwrap();
        let insert = "insert into account (account_id, added_at) values (?, ?)";
        let results = db
            .batch(&[
                q(insert, vec![json!(1), json!(100)], Method::Run),
                q(insert, vec![json!(2), json!(100)], Method::Run),
                q(
                    "select account_id from account order by account_id",
                    vec![],
                    Method::All,
                ),
            ])
            .unwrap();
        assert_eq!(results[2].rows, vec![vec![json!(1)], vec![json!(2)]]);
    }

    #[test]
    fn les_contraintes_check_refusent_un_resultat_inconnu() {
        let db = Db::open_in_memory().unwrap();
        let err = db
            .batch(&[
                q("insert into account (account_id, added_at) values (1, 0)", vec![], Method::Run),
                q(
                    "insert into match (match_id, start_time, duration_s, match_mode, game_mode, updated_at) values (10, 0, 0, 1, 1, 0)",
                    vec![],
                    Method::Run,
                ),
                q(
                    "insert into my_match (account_id, match_id, start_time, hero_id, team, outcome, outcome_source, kills, deaths, assists, net_worth, last_hits, denies) values (1, 10, 0, 1, 0, 'victoire', 'api', 0, 0, 0, 0, 0, 0)",
                    vec![],
                    Method::Run,
                ),
            ])
            .unwrap_err();
        assert!(err.contains("CHECK"), "{err}");
        assert_eq!(count(&db, "match"), 0);
    }

    #[test]
    fn les_cles_etrangeres_sont_actives() {
        let db = Db::open_in_memory().unwrap();
        let err = db
            .query(&q(
                "insert into match_ban (match_id, hero_id) values (999, 1)",
                vec![],
                Method::Run,
            ))
            .unwrap_err();
        assert!(err.contains("FOREIGN KEY"), "{err}");
    }

    #[test]
    fn conversion_des_valeurs() {
        let db = Db::open_in_memory().unwrap();
        let r = db
            .query(&q(
                "select ?, ?, ?, ?, ?",
                vec![
                    json!(null),
                    json!(true),
                    json!(4_294_967_295_i64),
                    json!(1.5),
                    json!("é"),
                ],
                Method::Get,
            ))
            .unwrap();
        assert_eq!(
            r.rows,
            vec![vec![
                json!(null),
                json!(1),
                json!(4_294_967_295_i64),
                json!(1.5),
                json!("é")
            ]]
        );
        assert!(db
            .query(&q("select ?", vec![json!([1])], Method::Get))
            .unwrap_err()
            .contains("composite"));
    }

    #[test]
    fn transaction_manuelle_refusee_hors_lot() {
        let db = Db::open_in_memory().unwrap();
        for sql in [
            "begin",
            "  BEGIN IMMEDIATE",
            "commit",
            "rollback",
            "savepoint a",
        ] {
            assert!(db.query(&q(sql, vec![], Method::Run)).is_err(), "{sql}");
        }
        assert!(db.query(&q("select 1", vec![], Method::Get)).is_ok());
    }

    #[test]
    fn get_ne_renvoie_qu_une_ligne() {
        let db = Db::open_in_memory().unwrap();
        let r = db
            .query(&q("select 1 union all select 2", vec![], Method::Get))
            .unwrap();
        assert_eq!(r.rows.len(), 1);
    }

    #[test]
    fn fichier_sauvegarde_avant_migration_et_rouvrable() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("lockiq.sqlite");
        {
            let db = Db::open(&path).unwrap();
            db.query(&q(
                "insert into account (account_id, added_at) values (7, 0)",
                vec![],
                Method::Run,
            ))
            .unwrap();
        }
        // Simule une base restée au schéma 0 : la réouverture doit sauvegarder puis migrer.
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch("PRAGMA user_version = 0; DROP TABLE IF EXISTS __probe;")
                .unwrap();
        }
        let reopened = Db::open(&path);
        // La migration 0000 recrée des tables existantes : elle échoue proprement,
        // la base reste intacte et une sauvegarde existe.
        assert!(reopened.is_err());
        assert!(dir.path().join("lockiq.sqlite.bak-v0").exists());
        let conn = Connection::open(&path).unwrap();
        let n: i64 = conn
            .query_row("select count(*) from account", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn base_v0_2_0_migree_sans_perte() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("lockiq.sqlite");
        // Base telle que la laisse la version 0.2.0 : trois migrations, des données.
        {
            let conn = Connection::open(&path).unwrap();
            for (_, sql) in &MIGRATIONS[..3] {
                conn.execute_batch(sql).unwrap();
            }
            conn.execute_batch(
                "insert into account (account_id, persona_name, added_at) values (7, 'a', 0);
                 insert into match (match_id, start_time, duration_s, match_mode, game_mode, has_detail, updated_at)
                   values (10, 5, 1800, 4, 1, 1, 0);
                 insert into my_match (account_id, match_id, start_time, hero_id, team, outcome, outcome_source, kills, deaths, assists, net_worth, last_hits, denies)
                   values (7, 10, 5, 1, 0, 'win', 'api', 1, 2, 3, 4, 5, 6);
                 insert into saved_query (account_id, name, spec, method_version, created_at, updated_at)
                   values (7, 'r', '{}', 'm2', 0, 0);
                 insert into ref_cache (route, params, fetched_at, body) values ('/a', '{}', 0, '[]');
                 insert into account (account_id, persona_name, added_at) values (900000001, 'LockIQ Demo', 0);
                 insert into match (match_id, start_time, duration_s, match_mode, game_mode, updated_at)
                   values (99000003, 5, 1800, 4, 1, 0);
                 insert into my_match (account_id, match_id, start_time, hero_id, team, outcome, outcome_source, kills, deaths, assists, net_worth, last_hits, denies)
                   values (900000001, 99000003, 5, 1, 0, 'win', 'api', 1, 2, 3, 4, 5, 6);
                 PRAGMA user_version = 3;",
            )
            .unwrap();
        }
        let db = Db::open(&path).unwrap();
        assert!(dir.path().join("lockiq.sqlite.bak-v3").exists());
        for table in ["account", "match", "my_match", "saved_query"] {
            assert_eq!(count(&db, table), 1, "{table}");
        }
        // Références de population : effacées, la démo v0.2.0 pouvait les avoir faussées.
        assert_eq!(count(&db, "ref_cache"), 0);
        // Les nouvelles tables sont vides et utilisables ; le déroulé suit son match.
        assert_eq!(count(&db, "coach_goal"), 0);
        db.query(&q(
            "insert into match_timeline (match_id, body) values (10, '{}')",
            vec![],
            Method::Run,
        ))
        .unwrap();
        db.query(&q(
            "delete from match where match_id = 10",
            vec![],
            Method::Run,
        ))
        .unwrap();
        assert_eq!(count(&db, "match_timeline"), 0);
    }

    #[test]
    fn base_plus_recente_refusee() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("lockiq.sqlite");
        drop(Db::open(&path).unwrap());
        Connection::open(&path)
            .unwrap()
            .execute_batch("PRAGMA user_version = 99;")
            .unwrap();
        let err = Db::open(&path).err().unwrap();
        assert!(err.contains("plus récente"), "{err}");
    }
}
