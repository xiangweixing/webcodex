<p align="right"><a href="README.md">English</a> · <strong>简体中文</strong></p>

# web-codex

**让 ChatGPT Web 端通过 OpenAI Secure MCP Tunnel 直接读取、搜索并修改本机多个项目文件。**

`web-codex` 是一款轻量级、零外部 npm 依赖的 Node.js + Windows 原生 WPF 桌面应用（`web-codex.exe`）及 Linux 命令行工具（`web-codex`），无需开放公网端口即可将本地多个代码仓库安全接入 ChatGPT Web。

## 核心特性

- **多项目同时挂载**：支持同时添加多个本地项目，ChatGPT 通过各项目的 `project_id` 直接操作，无需在桌面端手动切换。
- **三段式权限胶囊（新增默认只读）**：
  - **灰色 · 只读** *（添加新项目默认选中）*：仅允许浏览目录、搜索代码、批量读取文件与查看 `git status` / `git diff`，严格拦截一切文件修改与命令执行。
  - **蓝色 · 读写**：允许读取以及创建、覆盖、追加、事务型精确文本替换（支持 SHA-256 乐观锁防覆盖）、应用补丁（`Unified Diff` 与 `*** Begin Patch`）、跨项目复制/移动与删除文件。
  - **绿色 · 超级模式**：完整文件读写能力 + 允许在项目目录内受控执行本地命令或测试（`run_project_command`）。
- **隧道成功密文保存 & 启动自动连接**：
  - 隧道连接就绪（`/readyz` 返回 `HTTP 200`）后，自动使用 **Windows DPAPI**（绑定当前登录用户）将 `Tunnel ID` 与 `运行时 API Key` 加密保存至 `data/desktop.json`，磁盘不落明文。
  - 下次打开 `web-codex.exe` 时自动解密并后台重连隧道。
- **中英双语界面（默认跟随系统）**：左下角支持随时切换 `跟随系统`、`简体中文` 与 `English`。
- **实时操作审计日志**：所有来自 ChatGPT Web 的读取、修改、命令与只读拦截记录一目了然。

## 快速开始

### Windows（原生 WPF 桌面版）

1. 运行 `windows\build.cmd` 编译生成 **`windows\web-codex.exe`** 后双击启动（需 **Node.js 20+**；若旧版 `CodexTeam.exe` 仍在托盘占用 `4317` 端口，请先将其退出）。
2. 在 **项目管理** 页点击 **「＋ 添加项目」** 选择本地文件夹。新项目默认处于 **灰色「只读」** 状态；拖动项目卡片右侧的三段式滑动胶囊即可切换 **只读 / 读写 / 超级**。
3. 打开 **隧道连接** 页，填入 `Tunnel ID` 和运行时 API Key 并点击 **「连接隧道」**，就绪后自动通过 Windows DPAPI 加密保存，下次打开自动重连。

### Linux（命令行版）

1. 在 Linux 机器上运行 `bash linux/install.sh`（需 **Node.js 20+**），脚本会自动创建 `~/.local/bin/web-codex` 软链并按架构（`amd64` / `arm64`）下载官方 Linux `tunnel-client` 至 `linux/bin/tunnel-client`。
2. 常用命令：
   ```bash
   web-codex up                                   # 启动后台并自动重连密文隧道
   web-codex projects add /path/to/your/repo      # 添加项目（默认只读）
   web-codex projects mode <id> readwrite         # 切换只读 / 读写 / 超级模式
   web-codex tunnel connect                       # 无回显输入 API Key，成功后 AES-256-GCM 密文保存
   web-codex status                               # 查看服务、隧道与项目状态
   web-codex diff --latest                        # 终端彩色高亮查看最近一次修改 Diff
   ```
3. 可选配置无头服务器常驻：`web-codex systemd install`。

4. 在 ChatGPT 网页端（**设置 → 连接器 / Plugins**）添加自定义 MCP Server，连接方式选择 **Tunnel** 并填入同一个 `Tunnel ID`。

## 暴露的 MCP 工具（14 个）

- **只读探索（全模式可用）**：`server_info`、`list_projects`、`project_overview`、`list_files`、`read_files`、`search_text`、`git_status`、`git_diff`
- **文件修改（读写 / 超级模式）**：`write_file`、`apply_text_edits`、`apply_patch`、`move_or_copy_path`、`delete_paths`
- **命令执行（仅超级模式）**：`run_project_command`

## 开发与测试

```powershell
# 运行多项目文件引擎与 MCP 协议单元测试
npm test

# 运行官方 tunnel-client 本地代理自检（需后台已运行）
npm run test:tunnel

# 使用系统自带 .NET Framework csc.exe 重新编译 windows/web-codex.exe
.\windows\build.cmd

# 运行桌面端 DPAPI 密文、双语完整性与 Node 运行时自检
.\windows\web-codex.exe --self-test
```
