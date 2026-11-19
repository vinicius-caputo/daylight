use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{path::Path, sync::Mutex};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub due: String,
    pub completed: bool,
    pub created_at: i64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub spotify_client_id: String,
    pub discord_client_id: String,
    pub fullscreen: bool,
    pub ambient_artwork: bool,
    pub progress_enabled: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { spotify_client_id: String::new(), discord_client_id: String::new(), fullscreen: false, ambient_artwork: true, progress_enabled: true }
    }
}

pub struct Database(Mutex<Connection>);

impl Database {
    pub fn open(path: &Path) -> Result<Self, String> {
        let db = Connection::open(path).map_err(|e| e.to_string())?;
        db.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS tasks (
                 id TEXT PRIMARY KEY, title TEXT NOT NULL, due TEXT NOT NULL,
                 completed INTEGER NOT NULL, created_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
        ).map_err(|e| e.to_string())?;
        Ok(Self(Mutex::new(db)))
    }

    pub fn tasks(&self) -> Result<Vec<Task>, String> {
        let db = self.0.lock().map_err(|_| "Task storage is unavailable.")?;
        let mut statement = db.prepare("SELECT id,title,due,completed,created_at FROM tasks ORDER BY created_at").map_err(|e| e.to_string())?;
        let rows = statement.query_map([], |row| Ok(Task {
            id: row.get(0)?, title: row.get(1)?, due: row.get(2)?,
            completed: row.get(3)?, created_at: row.get(4)?,
        })).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn save_tasks(&self, tasks: Vec<Task>) -> Result<(), String> {
        if tasks.len() > 10000 { return Err("The task limit has been reached.".into()); }
        for task in &tasks {
            if task.id.is_empty() || task.id.len() > 100 || task.title.trim().is_empty()
                || task.title.chars().count() > 240 || task.due.len() != 10
                || chrono::NaiveDate::parse_from_str(&task.due, "%Y-%m-%d").is_err()
                || task.created_at < 0 {
                return Err("A task has an invalid title or date. No changes were saved.".into());
            }
        }
        let mut db = self.0.lock().map_err(|_| "Task storage is unavailable.")?;
        let transaction = db.transaction().map_err(|e| e.to_string())?;
        transaction.execute("DELETE FROM tasks", []).map_err(|e| e.to_string())?;
        for task in tasks {
            transaction.execute("INSERT INTO tasks(id,title,due,completed,created_at) VALUES(?1,?2,?3,?4,?5)",
                params![task.id, task.title.trim(), task.due, task.completed, task.created_at]).map_err(|e| e.to_string())?;
        }
        transaction.commit().map_err(|e| e.to_string())
    }

    pub fn settings(&self) -> Result<Settings, String> {
        let db = self.0.lock().map_err(|_| "Settings storage is unavailable.")?;
        match db.query_row("SELECT value FROM preferences WHERE key='settings'", [], |row| row.get::<_, String>(0)) {
            Ok(value) => serde_json::from_str(&value).map_err(|_| "Saved settings could not be read.".into()),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(Settings::default()),
            Err(error) => Err(error.to_string()),
        }
    }

    pub fn save_settings(&self, settings: &Settings) -> Result<(), String> {
        if (!settings.spotify_client_id.is_empty() && (settings.spotify_client_id.len() != 32 || !settings.spotify_client_id.bytes().all(|c| c.is_ascii_hexdigit())))
            || (!settings.discord_client_id.is_empty() && (!(17..=22).contains(&settings.discord_client_id.len()) || !settings.discord_client_id.bytes().all(|c| c.is_ascii_digit()))) {
            return Err("Check your application Client ID.".into());
        }
        self.0.lock().map_err(|_| "Settings storage is unavailable.")?
            .execute("INSERT INTO preferences(key,value) VALUES('settings',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                [serde_json::to_string(settings).map_err(|e| e.to_string())?]).map_err(|e| e.to_string())?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failed_replacement_preserves_tasks() {
        let db = Database::open(Path::new(":memory:")).unwrap();
        let task = Task { id: "one".into(), title: "Keep me".into(), due: "2026-11-16".into(), completed: false, created_at: 1 };
        db.save_tasks(vec![task.clone()]).unwrap();
        assert!(db.save_tasks(vec![task.clone(), task]).is_err());
        assert_eq!(db.tasks().unwrap().len(), 1);
        assert_eq!(db.tasks().unwrap()[0].title, "Keep me");
    }

    #[test]
    fn invalid_dates_are_rejected_before_writing() {
        let db = Database::open(Path::new(":memory:")).unwrap();
        let task = Task { id: "one".into(), title: "Test".into(), due: "2026-02-30".into(), completed: false, created_at: 1 };
        assert!(db.save_tasks(vec![task]).is_err());
        assert!(db.tasks().unwrap().is_empty());
    }
}
