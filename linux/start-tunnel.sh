#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CLIENT="$SCRIPT_DIR/bin/tunnel-client"

if [ ! -x "$CLIENT" ]; then
  echo "Error: $CLIENT not found. Run 'web-codex tunnel install' or 'bash linux/install.sh' first." >&2
  exit 1
fi

TUNNEL_ID="${1:-${CONTROL_PLANE_TUNNEL_ID:-}}"
if [ -z "$TUNNEL_ID" ]; then
  read -r -p "Tunnel ID (from OpenAI Platform Tunnels): " TUNNEL_ID
fi
if [[ ! "$TUNNEL_ID" =~ ^tunnel_[a-zA-Z0-9_-]+$ ]]; then
  echo "Invalid Tunnel ID." >&2
  exit 1
fi

curl -fsS "http://127.0.0.1:4317/api/health" >/dev/null

NODE_BIN="$(command -v node)"
PROFILE_DIR="$ROOT_DIR/tunnel/profiles"
MCP_CMD="\"$NODE_BIN\" \"$ROOT_DIR/tunnel/mcp-server.mjs\""
mkdir -p "$PROFILE_DIR"

"$CLIENT" init --sample sample_mcp_stdio_local \
  --profile web-codex --profile-dir "$PROFILE_DIR" \
  --tunnel-id "$TUNNEL_ID" --mcp-command "$MCP_CMD" \
  --control-plane-api-key-ref env:CONTROL_PLANE_API_KEY \
  --health-listen-addr "127.0.0.1:4318" --force

if [ -z "${CONTROL_PLANE_API_KEY:-}" ]; then
  read -r -s -p "Runtime API key (hidden): " CONTROL_PLANE_API_KEY
  echo ""
  export CONTROL_PLANE_API_KEY
fi

"$CLIENT" doctor --profile web-codex --profile-dir "$PROFILE_DIR" --explain
echo "Starting Secure MCP Tunnel. Local status: http://127.0.0.1:4318/ui"
exec "$CLIENT" run --profile web-codex --profile-dir "$PROFILE_DIR"
