#!/usr/bin/env bash
# Set up an OpenSekai checkout in a Linux cloud container. See docs/agent-intake.md.
# Safe to run again: each step skips work that is already done.
# On macOS and other hosts, the cloud-only steps (Node download, apt) are skipped.
# Private fixtures need OPENSEKAI_FIXTURES_S3_ENDPOINT, _ACCESS_KEY_ID and _SECRET_ACCESS_KEY.
# Without them, setup skips the private fixtures and continues.
# OPENSEKAI_RELEASE_BUILD=1 (the release workflow) stops after the install and the tracking models:
# no Playwright, no pnpm build, no fixtures, and no GPU probe.
set -euo pipefail

readonly NODE_VERSION=26.10.0
readonly PNPM_VERSION=12.8.1
readonly TAURI_PACKAGES=(
  libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev libjavascriptcoregtk-4.1-dev
  librsvg2-dev libxdo-dev libayatana-appindicator3-dev build-essential pkg-config
)
# Software rendering: Mesa lavapipe (Vulkan) and a virtual X display for headed runs.
readonly RENDER_PACKAGES=(mesa-vulkan-drivers libvulkan1 vulkan-tools xvfb xauth)

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cache_dir="${XDG_CACHE_HOME:-$HOME/.cache}/opensekai"
cd "$repo_root"

log() { printf 'cloud-setup: %s\n' "$*"; }
warn() { printf 'cloud-setup: warning: %s\n' "$*" >&2; }
die() { printf 'cloud-setup: error: %s\n' "$*" >&2; exit 1; }

cloud=false
if [[ $(uname -s) == Linux && $(uname -m) == x86_64 ]]; then
  cloud=true
else
  log "host is $(uname -s) $(uname -m): skip the Node download and apt steps"
fi

# a. Node
node_dir="$cache_dir/node/node-v$NODE_VERSION-linux-x64"
if $cloud; then
  if [[ $(node -v 2>/dev/null || true) != "v$NODE_VERSION" ]]; then
    if [[ ! -x $node_dir/bin/node ]]; then
      log "download Node $NODE_VERSION"
      mkdir -p "$cache_dir/node"
      tarball="node-v$NODE_VERSION-linux-x64.tar.xz"
      base="https://nodejs.org/dist/v$NODE_VERSION"
      curl -fsSL -o "$cache_dir/node/$tarball" "$base/$tarball"
      curl -fsSL -o "$cache_dir/node/SHASUMS256.txt" "$base/SHASUMS256.txt"
      (cd "$cache_dir/node" && grep " $tarball\$" SHASUMS256.txt | sha256sum -c --quiet -)
      tar -xJf "$cache_dir/node/$tarball" -C "$cache_dir/node"
      rm -f "$cache_dir/node/$tarball"
    fi
    export PATH="$node_dir/bin:$PATH"
  fi
  path_line="export PATH=\"$node_dir/bin:\$PATH\""
  if ! grep -qxF "$path_line" "$HOME/.bashrc" 2>/dev/null; then
    printf '%s\n' "$path_line" >>"$HOME/.bashrc"
  fi
  # Claude Code SessionStart hooks read later environment from this file.
  if [[ -n ${CLAUDE_ENV_FILE:-} ]] && ! grep -qxF "$path_line" "$CLAUDE_ENV_FILE" 2>/dev/null; then
    printf '%s\n' "$path_line" >>"$CLAUDE_ENV_FILE"
  fi
fi
if [[ $(node -v 2>/dev/null || true) != "v$NODE_VERSION" ]]; then
  $cloud && die "node is $(node -v 2>/dev/null || echo missing), expected v$NODE_VERSION"
  warn "node is $(node -v 2>/dev/null || echo missing), expected v$NODE_VERSION"
fi

# b. pnpm through corepack
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
if [[ $(pnpm -v 2>/dev/null || true) != "$PNPM_VERSION" ]]; then
  if ! command -v corepack >/dev/null; then
    # Node 25 and later do not bundle corepack.
    log "install corepack"
    npm install --global --silent corepack
  fi
  corepack enable
  hash -r
fi
[[ $(pnpm -v) == "$PNPM_VERSION" ]] || die "pnpm is $(pnpm -v), expected $PNPM_VERSION"

# c. Tauri 2 Linux build packages and software rendering packages
sudo=()
[[ $(id -u) -eq 0 ]] || sudo=(sudo)
if $cloud; then
  if ! { command -v pkg-config >/dev/null && pkg-config --exists webkit2gtk-4.1 &&
    command -v Xvfb >/dev/null && compgen -G '/usr/share/vulkan/icd.d/lvp_icd*.json' >/dev/null; }; then
    log "install the Tauri 2 Linux packages and the software rendering packages"
    "${sudo[@]}" apt-get update -qq
    "${sudo[@]}" env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
      "${TAURI_PACKAGES[@]}" "${RENDER_PACKAGES[@]}"
  fi
fi

release=false
[[ ${OPENSEKAI_RELEASE_BUILD:-} == 1 ]] && release=true

# d. Workspace and the Playwright browser for headless render checks
pnpm install --frozen-lockfile
ui_version() {
  node -p "require('./apps/desktop/node_modules/@oshi-connect/ui/package.json').version" 2>/dev/null || echo missing
}
if $release; then
  log "release build: skip the Playwright browser"
elif $cloud; then
  pnpm exec playwright install --with-deps chromium >/dev/null
else
  pnpm exec playwright install chromium >/dev/null
fi

# e. Build. The build reads the tracking models from a cache; fill it first.
pnpm exec tsx scripts/prepare-tracking.ts --download >/dev/null
if $release; then
  printf 'cloud-setup: done (release build): node %s, pnpm %s, %s, UI kit %s\n' \
    "$(node -v)" "$(pnpm -v)" "$(rustc --version 2>/dev/null || echo 'rustc missing')" "$(ui_version)"
  exit 0
fi
pnpm build

# f. Test fixtures in fixtures/local. A failed download does not stop setup.
fixtures=$(pnpm exec tsx scripts/prepare-fixtures.ts) || {
  warn "fixture download failed; fixture checks are unavailable"
  fixtures=unavailable
}
gpu=$(pnpm exec tsx scripts/gpu-probe.ts 2>/dev/null) || gpu=unavailable

# g. Summary
printf 'cloud-setup: done: node %s, pnpm %s, %s, UI kit %s\n' \
  "$(node -v)" "$(pnpm -v)" "$(rustc --version 2>/dev/null || echo 'rustc missing')" "$(ui_version)"
printf 'cloud-setup: fixtures: %s\n' "$fixtures"
printf 'cloud-setup: gpu: %s\n' "$gpu"
