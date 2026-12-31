#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ $(uname -s) != Darwin || $(uname -m) != arm64 ]]; then
  echo '需要 Apple Silicon macOS。Windows 请使用 run.bat。' >&2
  exit 1
fi
app="$PWD/build/launch/fast-gdb-explorer.app"
if [[ ${1:-} == --run-only ]]; then
  [[ -x "$app/Contents/MacOS/explorer-runner" ]] || { echo '请先运行 ./run.sh'; exit 1; }
  exec open "$app"
fi
xcrun --find clang++ >/dev/null && git --version >/dev/null || { echo '请先运行 xcode-select --install'; exit 1; }
cache="$PWD/build/bootstrap"
mkdir -p "$cache"
fetch() {
  if ! [[ -f "$2" ]] || [[ "$(shasum -a 256 "$2" | cut -d' ' -f1)" != "$3" ]]; then
    curl --retry 3 -fL "$1" -o "$2"
    echo "$3  $2" | shasum -a 256 -c -
  fi
}
export MAMBA_ROOT_PREFIX="$cache/mamba"
deps="$cache/deps"
sdk="$cache/fast-gdb-1.0.1-unified-Darwin-arm64"
if [[ ! -f "$deps/.ready" ]]; then
  fetch https://micro.mamba.pm/api/micromamba/osx-arm64/2.3.3 "$cache/mamba.tar.bz2" bd5b8d3f151c3ad2d92f0fb918806543d713c7f67895c020db4041097a7f004d
  tar xjf "$cache/mamba.tar.bz2" -C "$cache" bin/micromamba
  "$cache/bin/micromamba" create -y --no-rc -p "$deps" -c conda-forge 'libgdal-core=3.13.*' 'cmake=3.31.*'
  touch "$deps/.ready"
fi
if [[ ! -f "$sdk/.ready" ]]; then
  fetch https://github.com/EdgarLQS/fast-gdb/releases/download/v1.0.1/fast-gdb-1.0.1-macos-unified.tar.gz "$cache/sdk.tar.gz" 1ed279451886c1cac78ffae58b42286c6f3366f68f02379941a28fab6b69912d
  tar xzf "$cache/sdk.tar.gz" -C "$cache"
  touch "$sdk/.ready"
fi
"$deps/bin/cmake" --preset macos-sdk -B build/launch "-DCMAKE_PREFIX_PATH=$sdk;$deps" -DBUILD_TESTING=OFF -DFETCHCONTENT_UPDATES_DISCONNECTED=ON
"$deps/bin/cmake" --build build/launch --parallel 3
if [[ ${1:-} != --build-only ]]; then open "$app"; fi
