#!/usr/bin/env bash
set -euo pipefail
project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
test_root="$project_root/.build-cache/storage-tests"
mkdir -p "$test_root/src"
cat > "$test_root/Cargo.toml" <<'TOML'
[package]
name = "daylight-storage-tests"
version = "0.1.0"
edition = "2021"
[dependencies]
rusqlite = { version = "0.32", features = ["bundled"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
chrono = "0.4"
base64 = "0.22"
url = "2"
TOML
cat > "$test_root/src/lib.rs" <<'RUST'
#[allow(dead_code)]
mod storage { include!(concat!(env!("DAYLIGHT_SOURCE_ROOT"), "/src-tauri/src/storage.rs")); }
#[allow(dead_code)]
mod tag_images { include!(concat!(env!("DAYLIGHT_SOURCE_ROOT"), "/src-tauri/src/tag_images.rs")); }
RUST
export DAYLIGHT_SOURCE_ROOT="$project_root"
cargo test --manifest-path "$test_root/Cargo.toml"
