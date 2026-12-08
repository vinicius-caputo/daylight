#!/usr/bin/env bash
# One-time setup, run from a terminal with access to GitHub and crates.io.
set -euo pipefail
project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"
key_path="$project_root/.updater-keys/daylight.key"
if [[ ! -s "$key_path" || ! -s "$key_path.pub" ]]; then
  echo 'The signing key is missing. Restore .updater-keys/daylight.key and its .pub backup; do not replace the published key.' >&2
  exit 1
fi
python3 - <<'PY'
from pathlib import Path
import json
config=json.loads(Path('src-tauri/tauri.conf.json').read_text())
if config['plugins']['updater']['pubkey'] != Path('.updater-keys/daylight.key.pub').read_text().strip():
    raise SystemExit('Signing public key does not match the application. Nothing was uploaded.')
PY
# The key travels through stdin, never a command argument or a printed value.
gh secret set DAYLIGHT_UPDATER_PRIVATE_KEY --repo vinicius-caputo/daylight < "$key_path"
# Resolve only the application dependency change, preserving existing locked
# dependencies wherever the new updater permits. CI then uses --locked.
cargo update --manifest-path src-tauri/Cargo.toml --package mini-monitor
cargo fetch --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc
printf '%s\n' 'Updater signing secret configured and Cargo.lock resolved.' 'Back up .updater-keys/daylight.key securely. It is required to sign future updates.'
