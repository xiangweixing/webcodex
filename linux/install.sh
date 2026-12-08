#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "=== WebCodex Linux Installer ==="

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20+ is required." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Error: Node.js 20+ is required (found $(node -v))." >&2
  exit 1
fi

chmod +x "$ROOT_DIR/linux/cli/webcodex.mjs" "$ROOT_DIR/linux/install.sh" "$ROOT_DIR/linux/start-tunnel.sh"
if [ -d "$ROOT_DIR/.githooks" ]; then
  chmod +x "$ROOT_DIR/.githooks/pre-commit" "$ROOT_DIR/.githooks/prepare-commit-msg" 2>/dev/null || true
fi

# Link CLI into ~/.local/bin/webcodex
LOCAL_BIN="${HOME}/.local/bin"
mkdir -p "$LOCAL_BIN"
ln -sf "$ROOT_DIR/linux/cli/webcodex.mjs" "$LOCAL_BIN/webcodex"
echo "Linked CLI: $LOCAL_BIN/webcodex -> $ROOT_DIR/linux/cli/webcodex.mjs"

# Download official Linux tunnel-client if not yet installed
if [ ! -x "$ROOT_DIR/linux/bin/tunnel-client" ]; then
  echo "Installing official OpenAI tunnel-client for Linux..."
  node "$ROOT_DIR/linux/cli/webcodex.mjs" tunnel install || echo "Warning: tunnel-client auto-download skipped; run 'webcodex tunnel install' later."
fi

echo ""
echo "Done! Ensure '$LOCAL_BIN' is in your PATH, then run:"
echo "  webcodex up"
echo "  webcodex projects add /path/to/your/repo"
echo "  webcodex tunnel connect"
