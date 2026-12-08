use base64::Engine;
use serde_json::{Map, Value};
use std::io::Read;

// Read only image paths explicitly listed in the saved dashboard configuration.
pub fn resolve(config: &Value) -> Value {
    let mut images = Map::new();
    let mut total = 0usize;
    if let Some(icons) = config["tags"]["icons"].as_array() {
        for icon in icons.iter().take(100) {
            let Some(image) = icon["image"].as_str() else { continue; };
            if images.contains_key(image) || image.starts_with("https:") || image.starts_with("/tag-icons/") { continue; }
            let path = if image.starts_with("file:") {
                match url::Url::parse(image).ok().filter(|u| u.host_str().is_none_or(|h| h.is_empty() || h == "localhost")).and_then(|u| u.to_file_path().ok()) {
                    Some(path) => path, None => continue,
                }
            } else { std::path::PathBuf::from(image) };
            let spelling = path.to_string_lossy();
            // Do not access UNC shares or Windows device paths.
            if !path.is_absolute() || spelling.starts_with("\\\\") || spelling.starts_with("//")
                || spelling.contains(':') && (!spelling.get(1..3).is_some_and(|s| s == ":\\" || s == ":/") || spelling.get(2..).is_some_and(|s| s.contains(':'))) { continue; }
            let Ok(file) = std::fs::File::open(&path) else { continue; };
            let Ok(metadata) = file.metadata() else { continue; };
            if !metadata.is_file() || metadata.len() > 2 * 1024 * 1024 || total + metadata.len() as usize > 16 * 1024 * 1024 { continue; }
            let mut bytes = Vec::new();
            if file.take(2 * 1024 * 1024 + 1).read_to_end(&mut bytes).is_err() || bytes.len() > 2 * 1024 * 1024 { continue; }
            let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") { "image/png" }
                else if bytes.starts_with(b"\xff\xd8\xff") { "image/jpeg" }
                else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") { "image/gif" }
                else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") { "image/webp" }
                else { continue; };
            total += bytes.len();
            images.insert(image.into(), Value::String(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))));
        }
    }
    Value::Object(images)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn configured_local_images_are_bounded_and_checked_by_content() {
        let folder = std::env::temp_dir().join(format!("daylight-icons-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir(&folder).unwrap();
        let image = folder.join("image.png"); let bad = folder.join("bad.png"); let large = folder.join("large.png"); let hidden = folder.join("not-listed.png");
        std::fs::write(&image, b"\x89PNG\r\n\x1a\n").unwrap();
        std::fs::write(&hidden, b"\x89PNG\r\n\x1a\n").unwrap();
        std::fs::write(&bad, b"arbitrary text").unwrap();
        std::fs::write(&large, vec![0; 2 * 1024 * 1024 + 1]).unwrap();
        let value = resolve(&serde_json::json!({"tags":{"icons":[
            {"image":image.to_str().unwrap()},{"image":bad.to_str().unwrap()},
            {"image":large.to_str().unwrap()},{"image":"https://example.com/icon.png"},
            {"image":"\\\\server\\share\\icon.png"},{"image":"//server/share/icon.png"}
        ]}}));
        assert_eq!(value.as_object().unwrap().len(), 1);
        assert!(value[image.to_str().unwrap()].as_str().unwrap().starts_with("data:image/png;base64,"));
        assert!(value.get(hidden.to_str().unwrap()).is_none());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
