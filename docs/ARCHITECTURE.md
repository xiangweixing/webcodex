# web-codex 系统架构文档

> 本文档结合手写架构总览与源码自动同步区块（`AUTO:BEGIN` ~ `AUTO:END`）。每次修改代码后，请运行 `npm run docs:arch`（或在构建 `build.cmd` 时自动触发）同步更新代码清单、HTTP 接口、MCP 工具与模块符号。

---

## 1. 系统总览

**web-codex** 是一个零外部 npm 依赖的本地多项目 MCP 桌面控制台，通过 **OpenAI Secure MCP Tunnel** 将本机多个代码仓库安全接入 **ChatGPT Web**，无需开放公网入站端口。

```mermaid
flowchart LR
    ChatGPT["ChatGPT Web<br/>(Custom MCP Connector)"]
    Cloud["OpenAI Secure<br/>MCP Tunnel"]
    Client["tunnel-client.exe<br/>(127.0.0.1:4318/readyz)"]
    MCP["tunnel/mcp-server.mjs<br/>(stdio JSON-RPC 2.0)"]
    Backend["server.mjs 本地后台<br/>(127.0.0.1:4317)"]
    Core["core/ 核心引擎<br/>(project-store + workspace-ops)"]
    WinUI["windows/web-codex.exe<br/>(Windows 原生 WPF + DPAPI)"]
    LinuxCLI["linux/cli/web-codex.mjs<br/>(Linux CLI + AES-256-GCM)"]
    Store["data/projects.json<br/>& data/activity.json"]

    ChatGPT <-->|"Tunnel ID"| Cloud
    Cloud <-->|"出站加密轮询"| Client
    Client <-->|"stdio"| MCP
    MCP <-->|"HTTP POST /api/mcp/call"| Backend
    WinUI <-->|"管理与审计轮询"| Backend
    LinuxCLI <-->|"CLI 管理与彩色 Diff"| Backend
    WinUI -->|"init / doctor / run"| Client
    LinuxCLI -->|"init / doctor / run"| Client
    Backend --> Core
    Backend <--> Store
```

---

## 2. 分层架构与职责

1. **平台专属控制层（非共享文件按 `windows/` 与 `linux/` 分治存放）**
   - **Windows 桌面端（`windows/desktop/`，原生 WPF / .NET Framework 4.x）**：由 `windows/build.cmd` 编译生成 `windows/web-codex.exe`，支持浅色/深色系统主题、中英双语、纯拖拽式三段权限胶囊（`ModeCapsule`）、高亮 Diff 详情窗（`ActivityDiffDialog`）、系统托盘常驻与 Windows DPAPI 密文自动重连。
   - **Linux 命令行端（`linux/`，零依赖 Node.js 20+ CLI）**：由 `linux/cli/web-codex.mjs` 提供全功能双语命令行控制台（后台启停、多项目三段式权限、无回显隧道连接、`tunnel install` 官方 Linux 客户端下载、ANSI 彩色 Diff 查看与 `systemd --user` 常驻），使用 `linux/vault.mjs` 的 AES-256-GCM（`0600` 权限）实现密文状态持久化与启动自动重连。

2. **MCP 协议桥接层（`tunnel/mcp-server.mjs`）**
   - 标准 `stdio` JSON-RPC 2.0 MCP Server（兼容 `2025-11-25` ~ `2024-11-05`）。
   - 向 ChatGPT Web 暴露结构化工具集，并将工具调用统一转发至本地后台 `127.0.0.1:4317/api/mcp/call`。

3. **本地后台守护层（`server.mjs`）**
   - 仅监听 `127.0.0.1:4317`，拒绝跨站 `Origin` 请求，使用 `data/server.lock` 保证单实例运行。
   - 统一负责项目增删改、全局写入总开关、MCP 工具分发、`_audit` Diff 剥离与持久化（列表接口轻量返回 `hasDiff`/`stats`，详情接口 `/api/activity/:id` 按需返回完整 Diff）。

4. **多项目文件与安全沙箱引擎（`core/`）**
   - `core/project-store.mjs`：管理多项目配置持久化、`readonly / readwrite / super` 三段式权限派生、目录合规校验（拒绝盘符根目录、UNC 路径、系统目录）与符号链接防逃逸解析（`resolveSafeProjectPath`）。
   - `core/workspace-ops.mjs`：实现目录概览、文件树、批量行区间读取（带 SHA-256 摘要）、全文/正则搜索、原子写入、事务型精确替换、双格式补丁（Unified Diff + `*** Begin Patch`）、跨项目移动/复制、安全删除、Git 状态/Diff 查询、零依赖行级 Unified Diff 生成以及超级模式受控命令执行。

---

## 3. 安全与权限模型

| 权限档位 | 胶囊颜色 | 浏览 / 搜索 / 读取 / Git | 创建 / 编辑 / 补丁 / 删改文件 | 执行项目本地命令 (`run_project_command`) |
| --- | --- | :---: | :---: | :---: |
| `readonly`（新增默认） | 灰色 | 允许 | 拦截 (`READ_ONLY_DENIED`) | 拦截 (`READ_ONLY_DENIED`) |
| `readwrite` | 蓝色 | 允许 | 允许（需全局写开关开启） | 拦截 (`EXEC_DENIED`) |
| `super` | 绿色 | 允许 | 允许（需全局写开关开启） | 允许（需全局写开关开启） |

---

## 4. 代码结构与接口清单（自动同步）

<!-- AUTO:BEGIN -->
### 4.1 源码模块与核心符号

| 文件路径 | 行数 | 导出符号 / 核心类 |
| --- | ---: | --- |
| `server.mjs` | 453 | `dispatchMcpTool` |
| `core/project-store.mjs` | 313 | `VALID_MODES`, `DEFAULT_BACKEND_URL`, `normalizeMode`, `derivePermissions`, `isSamePath`, `isPathInside`, `validateProjectDirectory`, `canonicalDir`, `normalizeProjectId`, `resolveSafeProjectPath`, `ProjectStore` |
| `core/workspace-ops.mjs` | 1111 | `PolicyError`, `assertCanWrite`, `assertCanExec`, `buildUnifiedDiff`, `getGitSummary`, `getProjectOverview`, `listProjectFiles`, `readProjectFiles`, `searchProjectText`, `writeProjectFile`, `applyTextEdits`, `applyProjectPatch`, `moveOrCopyPath`, `deleteProjectPaths`, `gitStatus`, `gitDiff`, `runProjectCommand` |
| `tunnel/mcp-server.mjs` | 345 | — |
| `tunnel/test-local.mjs` | 159 | — |
| `windows/desktop/WebCodexData.cs` | 585 | `I18n`, `TunnelState`, `TunnelVault`, `Data`, `HealthClient`, `ModernFolderPicker`, `FileOpenDialogRCW`, `SelfTest` |
| `windows/desktop/WebCodexWindow.cs` | 1993 | `Program`, `Theme`, `ModeCapsule`, `ProjectDialog`, `ActivityTimestamp`, `ActivityDiffDialog`, `MainWindow` |
| `windows/desktop/build.ps1` | 63 | — |
| `windows/start-tunnel.ps1` | 50 | — |
| `linux/cli/web-codex.mjs` | 741 | — |
| `linux/vault.mjs` | 123 | `redactSecret`, `LinuxTunnelVault` |
| `linux/install.sh` | 48 | — |
| `linux/start-tunnel.sh` | 44 | — |
| `scripts/update-architecture.mjs` | 174 | — |
| `.githooks/pre-commit` | 27 | — |
| `.githooks/prepare-commit-msg` | 56 | — |
| `test/workspace-ops.test.mjs` | 196 | — |
| `test/mcp-server.test.mjs` | 172 | — |
| `test/cli-and-vault.test.mjs` | 149 | — |

### 4.2 本地后台 HTTP API（`127.0.0.1:4317`）

| 方法 | 路径 |
| --- | --- |
| `GET` | `/api/health` |
| `GET` | `/api/state` |
| `POST` | `/api/settings` |
| `POST` | `/api/projects` |
| `GET` | `/api/activity` |
| `POST` | `/api/activity/clear` |
| `POST` | `/api/mcp/call` |
| `POST` | `/api/shutdown` |
| `PUT / PATCH` | `/api/projects/:id` |
| `DELETE` | `/api/projects/:id` |
| `GET` | `/api/activity/:id` |

### 4.3 MCP 工具清单（共 14 个）

| 工具名 | 类型 | 说明 |
| --- | --- | --- |
| `server_info` | 只读 | Check local web-codex backend health, global write switch, and mounted project count. |
| `list_projects` | 只读 | List all locally mounted projects, their IDs, permission modes (readonly / readwrite / super), and Git branches. |
| `project_overview` | 只读 | Get top-level directory entries, manifest files, and Git branch/dirty status for a project. |
| `list_files` | 只读 | List files and directories inside a project with optional subpath, depth, and glob filter. |
| `read_files` | 只读 | Read 1 to 10 project files in a batch, returning content, line range, and sha256 digest for safe editing. |
| `search_text` | 只读 | Search text or regular expressions across files in a project. |
| `write_file` | 写入 / 执行 | Create, overwrite, or append to a file in a readwrite or super project. |
| `apply_text_edits` | 写入 / 执行 | Apply one or more exact text replacements atomically to a file in a readwrite or super project. |
| `apply_patch` | 写入 / 执行 | Apply a multi-file patch (Unified Diff or *** Begin Patch format) to a readwrite or super project. |
| `move_or_copy_path` | 写入 / 执行 | Move/rename a file or directory within a writable project, or copy across mounted projects. |
| `delete_paths` | 写入 / 执行 | Delete one or more files or directories in a readwrite or super project. |
| `git_status` | 只读 | Inspect Git branch and working tree changes for a project. |
| `git_diff` | 只读 | Inspect Git diff (working tree or staged) for a project or specific file. |
| `run_project_command` | 写入 / 执行 | Execute a command or test suite inside a project (only allowed when project is in Super Mode). |
<!-- AUTO:END -->
