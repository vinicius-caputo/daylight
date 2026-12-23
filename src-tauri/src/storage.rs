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
    pub background_blur: u8,
    pub progress_enabled: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { spotify_client_id: String::new(), discord_client_id: String::new(), fullscreen: false, ambient_artwork: true, background_blur: 24, progress_enabled: true }
    }
}

pub struct Database(Mutex<Connection>);

impl Database {
    pub fn dashboard(&self) -> Result<serde_json::Value, String> {
        let db = self.0.lock().map_err(|_| "Dashboard storage is unavailable.")?;
        match db.query_row("SELECT value FROM preferences WHERE key='dashboard'", [], |row| row.get::<_, String>(0)) {
            Ok(value) => serde_json::from_str(&value).map_err(|_| "Saved dashboard could not be read. It has been preserved.".into()),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(serde_json::Value::Null),
            Err(error) => Err(error.to_string()),
        }
    }

    pub fn save_dashboard(&self, value: &serde_json::Value) -> Result<(), String> {
        let text = serde_json::to_string(value).map_err(|e| e.to_string())?;
        let icons = value["tags"]["icons"].as_array().ok_or("Invalid tag icons.")?;
        let calendars = value["calendars"].as_array().ok_or("Invalid calendars.")?;
        let activities = value["activities"].as_array().ok_or("Invalid activities.")?;
        if text.len() > 16 * 1024 * 1024 || value["version"].as_u64() != Some(1)
            || value["tags"]["version"].as_u64() != Some(1) || icons.len() > 100 || calendars.len() > 8 || activities.len() > 1000
            || !value["layout"].is_object() { return Err("Invalid dashboard configuration or size limit exceeded.".into()); }
        for icon in icons {
            if icon["image"].as_str().filter(|s| !s.is_empty() && s.len() <= 2048).is_none()
                || icon["aliases"].as_array().filter(|a| !a.is_empty() && a.len() <= 20 && a.iter().all(|v| v.as_str().is_some_and(|s| !s.trim().is_empty() && s.len() <= 240))).is_none() {
                return Err("Invalid tag icon.".into());
            }
        }
        for calendar in calendars {
            if calendar["content"].as_str().filter(|s| s.len() <= 2 * 1024 * 1024).is_none() { return Err("Calendar exceeds 2 MB.".into()); }
        }
        self.0.lock().map_err(|_| "Dashboard storage is unavailable.")?
            .execute("INSERT INTO preferences(key,value) VALUES('dashboard',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [text]).map_err(|e| e.to_string())?;
        Ok(())
    }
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
        if settings.background_blur > 60 { return Err("Background blur must be between 0 and 60.".into()); }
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

    fn sample_dashboard() -> serde_json::Value {
        serde_json::json!({"version":1,"layout":{"preset":"classic","assignments":{}},
            "tags":{"version":1,"icons":[]},"calendars":[],"activities":[],"widgetData":{}})
    }

    #[test]
    fn blur_preference_migrates_and_round_trips() {
        let legacy: Settings = serde_json::from_str(r#"{"fullscreen":true,"ambientArtwork":false,"progressEnabled":false}"#).unwrap();
        assert_eq!(legacy.background_blur, 24);
        assert!(legacy.fullscreen);
        assert!(!legacy.ambient_artwork);
        assert!(!legacy.progress_enabled);
        let db = Database::open(Path::new(":memory:")).unwrap();
        let mut settings = legacy;
        settings.background_blur = 0;
        db.save_settings(&settings).unwrap();
        assert_eq!(db.settings().unwrap().background_blur, 0);
        settings.background_blur = 60;
        db.save_settings(&settings).unwrap();
        assert_eq!(db.settings().unwrap().background_blur, 60);
        settings.background_blur = 61;
        assert!(db.save_settings(&settings).is_err());
        assert_eq!(db.settings().unwrap().background_blur, 60);
    }

    #[test]
    fn dashboard_storage_preserves_tasks_and_settings() {
        let db = Database::open(Path::new(":memory:")).unwrap();
        let task = Task { id: "one".into(), title: "[PAGS] Keep me".into(), due: "2026-12-02".into(), completed: false, created_at: 1 };
        db.save_tasks(vec![task]).unwrap();
        let mut settings = Settings::default(); settings.progress_enabled = false;
        db.save_settings(&settings).unwrap();
        let mut dashboard = sample_dashboard();
        dashboard["widgetData"] = serde_json::json!({"notes":{"text":"Preserve me"}});
        db.save_dashboard(&dashboard).unwrap();
        assert_eq!(db.dashboard().unwrap(), dashboard);
        assert_eq!(db.tasks().unwrap()[0].title, "[PAGS] Keep me");
        assert!(!db.settings().unwrap().progress_enabled);
        assert_eq!(db.settings().unwrap().ambient_artwork, settings.ambient_artwork);
    }

    #[test]
    fn invalid_dashboard_write_leaves_previous_document_untouched() {
        let db = Database::open(Path::new(":memory:")).unwrap();
        let valid = sample_dashboard(); db.save_dashboard(&valid).unwrap();
        let mut invalid = valid.clone(); invalid["tags"]["icons"] = serde_json::json!([{"aliases":[],"image":"x"}]);
        assert!(db.save_dashboard(&invalid).is_err());
        assert_eq!(db.dashboard().unwrap(), valid);
        invalid = valid.clone(); invalid["calendars"] = serde_json::json!([{"content":"x".repeat(2 * 1024 * 1024 + 1)}]);
        assert!(db.save_dashboard(&invalid).is_err());
        assert_eq!(db.dashboard().unwrap(), valid);
    }

    #[test]
    fn malformed_saved_dashboard_is_reported_without_resetting_it() {
        let db = Database::open(Path::new(":memory:")).unwrap();
        db.0.lock().unwrap().execute("INSERT INTO preferences(key,value) VALUES('dashboard','broken')", []).unwrap();
        assert!(db.dashboard().is_err());
        let saved: String = db.0.lock().unwrap().query_row("SELECT value FROM preferences WHERE key='dashboard'", [], |r| r.get(0)).unwrap();
        assert_eq!(saved, "broken");
        assert!(db.tasks().unwrap().is_empty());
    }
}
