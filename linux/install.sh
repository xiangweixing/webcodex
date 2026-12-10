#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "=== web-codex Linux Installer ==="

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20+ is required." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Error: Node.js 20+ is required (found $(node -v))." >&2
  exit 1
fi

chmod +x "$ROOT_DIR/linux/cli/web-codex.mjs" "$ROOT_DIR/linux/install.sh" "$ROOT_DIR/linux/start-tunnel.sh"
if [ -d "$ROOT_DIR/.githooks" ]; then
  chmod +x "$ROOT_DIR/.githooks/pre-commit" "$ROOT_DIR/.githooks/prepare-commit-msg" 2>/dev/null || true
fi

# Link CLI into ~/.local/bin/web-codex (and clean up legacy ~/.local/bin/webcodex symlink if it points here)
LOCAL_BIN="${HOME}/.local/bin"
mkdir -p "$LOCAL_BIN"
if [ -L "$LOCAL_BIN/webcodex" ]; then
  LEGACY_TARGET="$(readlink "$LOCAL_BIN/webcodex" 2>/dev/null || true)"
  if [ "$LEGACY_TARGET" = "$ROOT_DIR/linux/cli/webcodex.mjs" ] || [ "$LEGACY_TARGET" = "$ROOT_DIR/linux/cli/web-codex.mjs" ]; then
    rm -f "$LOCAL_BIN/webcodex"
  fi
fi
ln -sf "$ROOT_DIR/linux/cli/web-codex.mjs" "$LOCAL_BIN/web-codex"
echo "Linked CLI: $LOCAL_BIN/web-codex -> $ROOT_DIR/linux/cli/web-codex.mjs"

# Download official Linux tunnel-client if not yet installed
if [ ! -x "$ROOT_DIR/linux/bin/tunnel-client" ]; then
  echo "Installing official OpenAI tunnel-client for Linux..."
  node "$ROOT_DIR/linux/cli/web-codex.mjs" tunnel install || echo "Warning: tunnel-client auto-download skipped; run 'web-codex tunnel install' later."
fi

echo ""
echo "Done! Ensure '$LOCAL_BIN' is in your PATH, then run:"
echo "  web-codex up"
echo "  web-codex projects add /path/to/your/repo"
echo "  web-codex tunnel connect"
