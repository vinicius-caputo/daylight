#!/usr/bin/env bash
set -euo pipefail
project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ "$(uname -s)" != "Linux" ]]; then printf 'Execute este script no Ubuntu/WSL.\n' >&2;exit 2;fi
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then printf 'Instale Node.js 22 ou mais recente primeiro.\n' >&2;exit 2;fi
node -e 'if(Number(process.versions.node.split(".")[0])<22)process.exit(2)'
if [[ "$(id -u)" == "0" ]]; then apt_command=(apt-get);else apt_command=(sudo apt-get);fi
"${apt_command[@]}" update
"${apt_command[@]}" install -y build-essential ca-certificates curl clang lld llvm nsis pkg-config
task_cargo_home="${CARGO_HOME:-$HOME/.cargo}"
if [[ -f "$task_cargo_home/env" ]]; then source "$task_cargo_home/env";fi
if ! command -v rustup >/dev/null 2>&1; then
  rust_installer="$(mktemp /tmp/daylight-rustup.XXXXXX)"
  trap 'rm -f -- "$rust_installer"' EXIT
  curl --proto '=https' --tlsv1.2 --fail --show-error --location https://sh.rustup.rs --output "$rust_installer"
  sh "$rust_installer" -y --profile minimal --default-toolchain stable
  source "$task_cargo_home/env"
fi
if ! command -v cargo-xwin >/dev/null 2>&1; then cargo install --locked cargo-xwin;fi
cd -- "$project_root"
npm run build:windows
