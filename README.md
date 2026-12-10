<p align="right"><strong>English</strong> · <a href="README.zh-CN.md">简体中文</a></p>

# web-codex

**Let ChatGPT Web read, search, and edit multiple local projects directly via OpenAI Secure MCP Tunnel.**

`web-codex` is a lightweight, zero-npm-dependency Node.js + native Windows WPF desktop application (`web-codex.exe`) and Linux CLI (`web-codex`). It connects your local codebases to ChatGPT Web without opening public inbound ports.

## Key Features

- **Multi-Project Simultaneous Access**: Mount multiple local repositories at once. ChatGPT targets each repository by its `project_id` without manual switching.
- **3-State Permission Capsule (Read-Only by Default)**:
  - **Gray · Read-Only** *(Default for newly added projects)*: Browse directories, search text/regex, batch-read files, and inspect `git status` / `git diff`. All file writes and shell commands are strictly blocked.
  - **Blue · Read-Write**: Read plus create, overwrite, append, atomic text edits (with SHA-256 optimistic lock), patch (`Unified Diff` & `*** Begin Patch`), move/copy across projects, and delete files.
  - **Green · Super Mode**: Full file read/write plus controlled command/test execution (`run_project_command`).
- **Encrypted Tunnel State & Auto-Reconnect**:
  - Once the OpenAI Secure MCP Tunnel connects and `/readyz` returns `HTTP 200`, your `Tunnel ID` and `Runtime API Key` are encrypted via **Windows DPAPI** (`DataProtectionScope.CurrentUser`) and saved to `data/desktop.json`.
  - Next time you launch `web-codex.exe`, it automatically decrypts the saved state and reconnects the tunnel in the background.
- **Bilingual UI (Follow System by Default)**: Switch between `Follow System`, `简体中文`, and `English` at any time in the bottom-left sidebar.
- **Real-Time Activity Audit**: Inspect every read, edit, command, or read-only block initiated by ChatGPT Web.

## Quick Start

### Windows (Native WPF Desktop)

1. Run `windows\build.cmd` to compile **`windows\web-codex.exe`**, then double-click it. (Requires **Node.js 20+**; if legacy `CodexTeam.exe` is still running on port `4317`, exit it from the system tray first.)
2. Click **`+ Add Project`**, pick a local folder, and confirm. New projects start in **Gray · Read-Only** mode. Drag the 3-state slider capsule on any project card to switch between **Read-Only**, **Read-Write**, and **Super**.
3. Open the **Secure Tunnel** tab, enter your `Tunnel ID` and Runtime API Key, and click **Connect Tunnel**. Once ready, credentials are encrypted via Windows DPAPI for automatic reconnect on next launch.

### Linux (CLI)

1. Run `bash linux/install.sh` (requires **Node.js 20+**). This links `web-codex` into `~/.local/bin/web-codex` and downloads the official Linux `tunnel-client` (`amd64` / `arm64`) into `linux/bin/tunnel-client`.
2. Start backend & auto-reconnect any saved encrypted tunnel:
   ```bash
   web-codex up
   web-codex projects add /path/to/your/repo      # defaults to Read-Only
   web-codex projects mode <id> readwrite         # switch to Read-Write or super
   web-codex tunnel connect                       # hidden API key prompt; AES-256-GCM encrypted on success
   web-codex status
   web-codex diff --latest                        # colored Unified Diff of the latest edit
   ```
3. Optional headless daemon: `web-codex systemd install`.

4. In ChatGPT Web (**Settings → Connectors / Plugins**), add a Custom MCP Server using **Tunnel** mode with the same `Tunnel ID`.

## Exposed MCP Tools (14)

- **Discovery & Read (All Modes)**: `server_info`, `list_projects`, `project_overview`, `list_files`, `read_files`, `search_text`, `git_status`, `git_diff`
- **File Mutation (`Read-Write` & `Super`)**: `write_file`, `apply_text_edits`, `apply_patch`, `move_or_copy_path`, `delete_paths`
- **Command Execution (`Super` Only)**: `run_project_command`

## Development & Tests

```powershell
# Run unit & MCP protocol tests
npm test

# Run local official tunnel-client proxy probe (requires backend running)
npm run test:tunnel

# Rebuild windows/web-codex.exe using built-in .NET Framework csc.exe
.\windows\build.cmd

# Run desktop DPAPI, I18n, and Node runtime self-test
.\windows\web-codex.exe --self-test
```
