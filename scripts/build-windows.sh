#!/usr/bin/env bash
set -euo pipefail
project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
windows_target="x86_64-pc-windows-msvc"
cd -- "$project_root"
if [[ -f "${CARGO_HOME:-$HOME/.cargo}/env" ]]; then source "${CARGO_HOME:-$HOME/.cargo}/env"; fi
missing_tools=()
for tool in node npm rustc cargo rustup cargo-xwin clang lld-link llvm-rc makensis; do
  if ! command -v "$tool" >/dev/null 2>&1; then missing_tools+=("$tool"); fi
done
if ((${#missing_tools[@]})); then
  printf 'Faltam ferramentas: %s\nExecute bash scripts/setup-windows-build.sh no seu terminal WSL.\n' "${missing_tools[*]}" >&2
  exit 2
fi
export XWIN_CACHE_DIR="${XWIN_CACHE_DIR:-$project_root/.build-cache/xwin}"
rustup target add "$windows_target"
npm ci
npm run desktop:build -- --runner cargo-xwin --target "$windows_target" --no-bundle
app_version="$(node -p 'require("./package.json").version')"
destination="$project_root/artifacts/windows"
executable="$destination/Daylight-${app_version}-x64.exe"
mkdir -p -- "$destination"
cp -- "$project_root/src-tauri/target/$windows_target/release/mini-monitor.exe" "$executable"
printf '\nAplicativo Windows gerado: %s\n' "$executable"
if ! npm run desktop:bundle -- --target "$windows_target" --bundles nsis; then
  printf '\nO instalador falhou, mas o executável está disponível em:\n  %s\nÉ necessário ter o Microsoft Edge WebView2 Runtime no Windows.\n' "$executable" >&2
  exit 1
fi
shopt -s nullglob
installers=("$project_root/src-tauri/target/$windows_target/release/bundle/nsis/"*.exe)
if ((${#installers[@]}==0)); then printf 'O empacotamento não gerou um instalador NSIS.\n' >&2;exit 1;fi
for installer in "${installers[@]}"; do cp -- "$installer" "$destination/";done
printf '\nInstalador salvo em %s\n' "$destination"
