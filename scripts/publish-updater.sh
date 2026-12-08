#!/usr/bin/env bash
# Complete first updater release from a network-enabled WSL/Linux terminal.
set -euo pipefail
project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"
if [[ "$(git branch --show-current)" != main ]]; then
  echo 'Run this script from the main branch.' >&2
  exit 1
fi
if ! git diff --cached --quiet; then
  echo 'There are already staged changes. Commit or unstage them before publishing.' >&2
  exit 1
fi
bash scripts/setup-updater.sh
npm run build
npm run test:dom
npm run test:release
XWIN_CACHE_DIR="$project_root/.build-cache/xwin" cargo xwin check --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --locked
version="$(node -p 'JSON.parse(require("fs").readFileSync("package.json", "utf8")).version')"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
git add -- .gitignore .github/workflows/windows.yml README.md package.json package-lock.json \
  src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json src-tauri/windows src-tauri/src/lib.rs src-tauri/src/updates.rs \
  src/App.tsx src/Dialog.tsx src/UpdateNotice.tsx src/styles.css tests/dom.cjs tests/release.test.mjs \
  scripts/prepare-release.mjs scripts/setup-updater.sh scripts/publish-updater.sh scripts/capture-screenshots.mjs scripts/test-windows-installer.ps1 \
  docs/updates.md docs/windows-installer.md docs/widgets.md "docs/releases/v$version.md"
git diff --cached --check
if ! git diff --cached --quiet; then
  git commit -m "Release Daylight $version"
fi
if git rev-parse --verify "refs/tags/v$version" >/dev/null 2>&1; then
  if [[ "$(git rev-list -n 1 "v$version")" != "$(git rev-parse HEAD)" ]]; then
    echo "Tag v$version already points to another commit; increment the version before publishing." >&2
    exit 1
  fi
else
  git tag -a "v$version" -m "Daylight $version: signed updates"
fi
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' \
  push --atomic https://github.com/vinicius-caputo/daylight.git refs/heads/main "refs/tags/v$version"
printf '%s\n' "Code and tag v$version published. Windows CI will test, sign and publish the release." \
  'https://github.com/vinicius-caputo/daylight/actions'
