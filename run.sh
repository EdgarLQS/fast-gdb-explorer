#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
usage() {
  echo '用法: ./run.sh [--run-only | --build | --build-only | --clean]'
  echo '默认复用已有程序。--run-only 只启动，--build 增量构建后启动，--build-only 仅构建，--clean 清理重建后启动。'
}
mode=${1:-auto}
if (( $# > 1 )); then usage >&2; exit 2; fi
case "$mode" in
  auto|--run-only|--build|--build-only|--clean) ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac

if [[ $(uname -s) != Darwin || $(uname -m) != arm64 ]]; then
  echo '需要 Apple Silicon macOS。Windows 请使用 run.bat。' >&2
  exit 1
fi
app="$PWD/build/launch/fast-gdb-explorer.app"
# Existing runners parse one JSON request. An empty object exits without
# opening data, but exercises the dynamic loader (including GDAL).
launch_app() {
  local bundle="$1" runner="$1/Contents/MacOS/explorer-runner" diagnostic lib
  [[ -x "$bundle/Contents/MacOS/fast-gdb-explorer" && -x "$runner" ]] || return 1
  if diagnostic=$("$runner" 2>&1 >/dev/null <<<'{}'); then
    exec open "$bundle"
  fi
  if [[ "$diagnostic" == *x265* ]]; then
    for lib in /opt/homebrew/opt/x265/lib /opt/homebrew/Cellar/x265/*/lib; do
      [[ -d "$lib" ]] || continue
      if DYLD_LIBRARY_PATH="$lib" "$runner" >/dev/null 2>&1 <<<'{}'; then
        exec open --env "DYLD_LIBRARY_PATH=$lib" "$bundle"
      fi
    done
  fi
  printf '无法运行 %s，跳过该构建。%s\n' "$runner" "$diagnostic" >&2
  return 1
}

if [[ "$mode" == auto || "$mode" == --run-only ]]; then
  launch_app "$app" || launch_app "$PWD/build/macos-sdk/fast-gdb-explorer.app" || :
  if [[ "$mode" == --run-only ]]; then
    echo '未找到可用程序，请运行 ./run.sh --build' >&2
    exit 1
  fi
  echo '没有可用的现成程序，开始本地构建…'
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
configure=(--preset macos-sdk -B build/launch "-DCMAKE_PREFIX_PATH=$sdk;$deps" -DBUILD_TESTING=OFF -DFETCHCONTENT_UPDATES_DISCONNECTED=ON)
build=(--build build/launch --parallel 3)
if [[ "$mode" == --clean ]]; then
  configure+=(--fresh)
  build+=(--clean-first)
fi
"$deps/bin/cmake" "${configure[@]}"
"$deps/bin/cmake" "${build[@]}"
if [[ "$mode" != --build-only ]]; then
  launch_app "$app" || { echo '构建后无法启动，请检查上面的依赖错误。' >&2; exit 1; }
fi
