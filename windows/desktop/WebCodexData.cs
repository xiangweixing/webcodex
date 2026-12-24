using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using Forms = System.Windows.Forms;

namespace WebCodexDesktop {
 static class I18n {
  public static string Preference = "system"; // "system" | "zh" | "en"
  public static string EffectiveLang {
   get {
    if (Preference == "zh" || Preference == "en") return Preference;
    var name = CultureInfo.CurrentUICulture.Name ?? "";
    return name.StartsWith("zh", StringComparison.OrdinalIgnoreCase) ? "zh" : "en";
   }
  }
  public static bool IsZh { get { return EffectiveLang == "zh"; } }

  static readonly Dictionary<string, string> Zh = new Dictionary<string, string> {
   {"app.title", "web-codex"},
   {"app.subtitle", "本地多项目 MCP 控制台"},
   {"nav.projects", "项目管理"},
   {"nav.tunnel", "隧道连接"},
   {"nav.activity", "操作日志"},
   {"sub.projects", "挂载多个本地项目，通过三段式胶囊实时控制只读、读写与超级模式。"},
   {"sub.tunnel", "连接 OpenAI Secure MCP Tunnel，成功后自动密文保存并在下次启动自动重连。"},
   {"sub.activity", "实时审计 ChatGPT Web 对本地项目发起的读取、编辑、命令与拦截记录。"},
   {"lang.label", "界面语言"},
   {"lang.system", "跟随系统"},
   {"lang.zh", "简体中文"},
   {"lang.en", "English"},
   {"svc.connecting", "●  正在启动本地服务…"},
   {"svc.online", "●  本地服务在线"},
   {"svc.offline", "○  本地服务离线"},
   {"svc.stopped", "○  后台服务已停止"},
   {"svc.stopBtn", "停止后台服务"},
   {"svc.startBtn", "启动后台服务"},
   {"svc.localHint", "仅监听 127.0.0.1:4317 · 数据保存在本机"},
   {"tun.badge.none", "○  隧道未连接"},
   {"tun.badge.connecting", "◌  正在连接隧道…"},
   {"tun.badge.ready", "✓  隧道已就绪"},
   {"tun.badge.external", "✓  隧道就绪（外部实例）"},
   {"tun.badge.failed", "○  隧道连接失败"},
   {"proj.add", "＋ 添加项目"},
   {"proj.globalWrite", "允许 ChatGPT 修改已授权的可读写 / 超级模式项目"},
   {"proj.stats", "已挂载 {0} 个项目  ·  只读 {1}  ·  读写 {2}  ·  超级 {3}"},
   {"proj.emptyTitle", "尚未挂载任何本地项目"},
   {"proj.emptyDesc", "点击右上角「＋ 添加项目」选择一个本地代码仓库。新增项目默认处于只读模式，安全无忧。"},
   {"proj.copyId", "复制 ID"},
   {"proj.copiedId", "已复制项目 ID：{0}"},
   {"proj.openDir", "打开目录"},
   {"proj.edit", "编辑"},
   {"proj.remove", "移除"},
   {"proj.removeConfirm", "确定移除项目「{0}」？仅从 web-codex 列表移除，不会删除磁盘上的任何文件。"},
   {"proj.removeTitle", "移除项目"},
   {"proj.dirMissing", "目录不存在或不可访问"},
   {"mode.readonly", "只读"},
   {"mode.readwrite", "读写"},
   {"mode.super", "超级"},
   {"mode.readonly.desc", "灰色只读（默认）：仅允许浏览目录、搜索代码、读取文件与查看 Git，拦截一切修改与命令。"},
   {"mode.readwrite.desc", "蓝色读写：允许读取并创建、修改、补丁、移动或删除项目文件，禁止执行本地命令。"},
   {"mode.super.desc", "绿色超级模式：允许完整文件读写，并允许在项目目录内执行命令或测试。"},
   {"mode.dragHint", "按住滑块左右拖动切换：只读 / 读写 / 超级"},
   {"dlg.addTitle", "添加本地项目"},
   {"dlg.editTitle", "编辑项目配置"},
   {"dlg.dir", "项目目录"},
   {"dlg.browse", "浏览…"},
   {"dlg.name", "显示名称"},
   {"dlg.id", "项目 ID（ChatGPT 引用标识）"},
   {"dlg.mode", "访问权限（左右拖动滑块切换）"},
   {"dlg.save", "保存"},
   {"dlg.addBtn", "添加项目"},
   {"dlg.cancel", "取消"},
   {"tun.cardTitle", "OpenAI Secure MCP Tunnel 配置"},
   {"tun.cardDesc", "无需开放公网端口。隧道就绪后自动通过 Windows DPAPI 加密保存连接状态，下次打开软件自动连接。"},
   {"tun.id", "Tunnel ID"},
   {"tun.copyId", "复制 ID"},
   {"tun.copiedTunnelId", "已复制 Tunnel ID"},
   {"tun.key", "运行时 API Key"},
   {"tun.keySavedHint", "已密文保存凭据（留空将直接使用已加密保存的 API Key 连接）"},
   {"tun.keyNewHint", "输入后点击「连接隧道」；连接就绪后由当前 Windows 用户 DPAPI 加密保存。"},
   {"tun.auto", "连接成功后密文保存状态，并在下次打开软件时自动连接"},
   {"tun.connect", "连接隧道"},
   {"tun.connecting", "正在连接…"},
   {"tun.connected", "隧道已连接"},
   {"tun.disconnect", "断开隧道"},
   {"tun.clearSecret", "清除密文状态"},
   {"tun.clearedSecret", "已清除加密保存的隧道状态并关闭自动连接。"},
   {"tun.checkReady", "检查就绪"},
   {"tun.localTest", "本地链路自检"},
   {"tun.localTestOk", "✓  本地链路自检通过（14 个 MCP 工具已就绪）"},
   {"tun.localTestFail", "○  本地链路自检未通过"},
   {"tun.savedNotice", "✓  隧道连接就绪 · 状态已通过 DPAPI 密文保存"},
   {"tun.mcpObserved", "已观测到 ChatGPT / MCP 调用 · 最近一次：{0}"},
   {"tun.mcpWaiting", "尚未观测到 MCP 调用 · 请在 ChatGPT 中添加此 Tunnel ID 并测试连接"},
   {"tun.logTitle", "隧道诊断日志 · 最新在上"},
   {"tun.logEmpty", "连接或执行本地链路自检后，最新诊断日志将显示在这里。"},
   {"tun.guideTitle", "如何在 ChatGPT Web 接入本地项目"},
   {"tun.guideBody", "1. 登录 OpenAI Platform 的 Tunnels 页面，创建或复用一个 Tunnel 并复制 tunnel_... ID。\n2. 在 Platform API Keys 页面生成具有 Tunnels Read + Use 权限的运行时 API Key。\n3. 在上方填入并点击「连接隧道」；状态显示就绪后，到 ChatGPT 设置 → 连接器 / Plugins 添加自定义 MCP Server，选择 Tunnel 方式并填入同一个 Tunnel ID 即可。"},
   {"tun.openPlatform", "打开 OpenAI Platform Tunnels…"},
   {"act.filterAll", "全部记录"},
   {"act.filterChanges", "仅看修改与命令"},
   {"act.filterBlocked", "仅看拦截与错误"},
   {"act.projectAll", "全部项目"},
   {"act.refresh", "刷新"},
   {"act.clear", "清空日志"},
   {"act.empty", "暂无操作记录。当 ChatGPT Web 通过 MCP 读取或修改项目时，这里会实时显示审计详情。"},
   {"act.status.ok.read", "读取"},
   {"act.status.ok.write", "修改"},
   {"act.status.ok.exec", "命令"},
   {"act.status.blocked", "只读拦截"},
   {"act.status.error", "错误"},
   {"act.viewDiff", "查看 Diff ▸"},
   {"act.diffTitle", "修改详情 · Diff"},
   {"act.copyDiff", "复制 Diff"},
   {"act.copiedDiff", "已复制 Diff 到剪贴板"},
   {"act.noDiff", "该记录未包含文本 Diff 快照。"},
   {"act.close", "关闭"},
   {"tray.open", "打开 web-codex"},
   {"tray.reconnect", "重连隧道"},
   {"tray.exit", "完全退出"},
   {"tray.minimized", "web-codex 已收起到系统托盘，后台与隧道继续运行。"},
   {"err.title", "操作未完成"},
   {"err.alreadyRunning", "web-codex 已在运行，请从系统托盘打开。"},
   {"err.invalidTunnel", "请输入有效的 Tunnel ID（格式：tunnel_...）和运行时 API Key。"},
   {"err.exitConfirm", "确定完全退出 web-codex？这将停止托管的隧道和本地后台服务。"},
   {"ready", "就绪"}
  };

  static readonly Dictionary<string, string> En = new Dictionary<string, string> {
   {"app.title", "web-codex"},
   {"app.subtitle", "Local Multi-Project MCP Console"},
   {"nav.projects", "Projects"},
   {"nav.tunnel", "Secure Tunnel"},
   {"nav.activity", "Activity Log"},
   {"sub.projects", "Mount multiple local repositories and switch Read-Only, Read-Write, or Super Mode in one click."},
   {"sub.tunnel", "Connect via OpenAI Secure MCP Tunnel. Verified credentials are encrypted via DPAPI for auto-reconnect."},
   {"sub.activity", "Real-time audit log of reads, edits, commands, and read-only blocks triggered by ChatGPT Web."},
   {"lang.label", "Language"},
   {"lang.system", "Follow System"},
   {"lang.zh", "简体中文"},
   {"lang.en", "English"},
   {"svc.connecting", "●  Starting local backend…"},
   {"svc.online", "●  Backend Online"},
   {"svc.offline", "○  Backend Offline"},
   {"svc.stopped", "○  Backend Stopped"},
   {"svc.stopBtn", "Stop Backend"},
   {"svc.startBtn", "Start Backend"},
   {"svc.localHint", "Loopback 127.0.0.1:4317 · Stored Locally"},
   {"tun.badge.none", "○  Tunnel Disconnected"},
   {"tun.badge.connecting", "◌  Connecting Tunnel…"},
   {"tun.badge.ready", "✓  Tunnel Ready"},
   {"tun.badge.external", "✓  Tunnel Ready (External)"},
   {"tun.badge.failed", "○  Tunnel Failed"},
   {"proj.add", "+ Add Project"},
   {"proj.globalWrite", "Allow ChatGPT to modify Read-Write / Super Mode projects"},
   {"proj.stats", "{0} Projects  ·  Read-Only {1}  ·  Read-Write {2}  ·  Super {3}"},
   {"proj.emptyTitle", "No local projects mounted yet"},
   {"proj.emptyDesc", "Click \"+ Add Project\" above to select a local repository. New projects default to Read-Only mode for safety."},
   {"proj.copyId", "Copy ID"},
   {"proj.copiedId", "Copied Project ID: {0}"},
   {"proj.openDir", "Open Folder"},
   {"proj.edit", "Edit"},
   {"proj.remove", "Remove"},
   {"proj.removeConfirm", "Remove project \"{0}\" from web-codex? Files on disk will NOT be deleted."},
   {"proj.removeTitle", "Remove Project"},
   {"proj.dirMissing", "Directory missing or inaccessible"},
   {"mode.readonly", "Read-Only"},
   {"mode.readwrite", "Read-Write"},
   {"mode.super", "Super"},
   {"mode.readonly.desc", "Gray · Read-Only (Default): Browse files, search text, read code, and inspect Git. All writes and commands are blocked."},
   {"mode.readwrite.desc", "Blue · Read-Write: Read plus create, edit, patch, move, or delete files. Local shell commands remain disabled."},
   {"mode.super.desc", "Green · Super Mode: Full file read/write plus controlled command and test execution inside the project."},
   {"mode.dragHint", "Drag slider left/right: Read-Only / Read-Write / Super"},
   {"dlg.addTitle", "Add Local Project"},
   {"dlg.editTitle", "Edit Project"},
   {"dlg.dir", "Project Directory"},
   {"dlg.browse", "Browse…"},
   {"dlg.name", "Display Name"},
   {"dlg.id", "Project ID (used by ChatGPT)"},
   {"dlg.mode", "Permission Mode (Drag Slider)"},
   {"dlg.save", "Save"},
   {"dlg.addBtn", "Add Project"},
   {"dlg.cancel", "Cancel"},
   {"tun.cardTitle", "OpenAI Secure MCP Tunnel"},
   {"tun.cardDesc", "No public port forwarding required. Once ready, your tunnel state is encrypted via Windows DPAPI for automatic reconnect on next launch."},
   {"tun.id", "Tunnel ID"},
   {"tun.copyId", "Copy ID"},
   {"tun.copiedTunnelId", "Copied Tunnel ID"},
   {"tun.key", "Runtime API Key"},
   {"tun.keySavedHint", "Encrypted credential saved (leave blank to reuse the saved API Key)"},
   {"tun.keyNewHint", "Enter key and click Connect Tunnel. Saved encrypted under your Windows account once ready."},
   {"tun.auto", "Save encrypted state on success and auto-connect on startup"},
   {"tun.connect", "Connect Tunnel"},
   {"tun.connecting", "Connecting…"},
   {"tun.connected", "Tunnel Connected"},
   {"tun.disconnect", "Disconnect"},
   {"tun.clearSecret", "Clear Saved State"},
   {"tun.clearedSecret", "Cleared encrypted tunnel state and disabled auto-connect."},
   {"tun.checkReady", "Check Ready"},
   {"tun.localTest", "Local Probe Test"},
   {"tun.localTestOk", "✓  Local proxy probe passed (14 MCP tools ready)"},
   {"tun.localTestFail", "○  Local proxy probe failed"},
   {"tun.savedNotice", "✓  Tunnel Ready · Encrypted state saved via DPAPI"},
   {"tun.mcpObserved", "MCP tool call observed · Last call: {0}"},
   {"tun.mcpWaiting", "No MCP call observed yet · Add this Tunnel ID in ChatGPT to verify"},
   {"tun.logTitle", "Tunnel Diagnostics · Latest on Top"},
   {"tun.logEmpty", "Diagnostic logs will appear here when connecting or running the local probe test."},
   {"tun.guideTitle", "Connect ChatGPT Web in 3 Steps"},
   {"tun.guideBody", "1. Open OpenAI Platform Tunnels, create or reuse a tunnel, and copy its tunnel_... ID.\n2. Create a Runtime API Key with Tunnels Read + Use permissions.\n3. Enter both above and click Connect Tunnel. Once ready, add a Custom MCP Server in ChatGPT Settings using Tunnel mode and the same Tunnel ID."},
   {"tun.openPlatform", "Open Platform Tunnels…"},
   {"act.filterAll", "All Events"},
   {"act.filterChanges", "Writes & Commands"},
   {"act.filterBlocked", "Blocked & Errors"},
   {"act.projectAll", "All Projects"},
   {"act.refresh", "Refresh"},
   {"act.clear", "Clear Log"},
   {"act.empty", "No activity recorded yet. Tool calls from ChatGPT Web will appear here in real time."},
   {"act.status.ok.read", "Read"},
   {"act.status.ok.write", "Write"},
   {"act.status.ok.exec", "Exec"},
   {"act.status.blocked", "Blocked"},
   {"act.status.error", "Error"},
   {"act.viewDiff", "View Diff ▸"},
   {"act.diffTitle", "Change Details · Diff"},
   {"act.copyDiff", "Copy Diff"},
   {"act.copiedDiff", "Diff copied to clipboard"},
   {"act.noDiff", "No text diff snapshot is available for this record."},
   {"act.close", "Close"},
   {"tray.open", "Open web-codex"},
   {"tray.reconnect", "Reconnect Tunnel"},
   {"tray.exit", "Exit"},
   {"tray.minimized", "web-codex minimized to system tray. Backend & tunnel keep running."},
   {"err.title", "Action Failed"},
   {"err.alreadyRunning", "web-codex is already running. Open it from the system tray."},
   {"err.invalidTunnel", "Please enter a valid Tunnel ID (tunnel_...) and Runtime API Key."},
   {"err.exitConfirm", "Exit web-codex and stop the local backend and tunnel?"},
   {"ready", "Ready"}
  };

  public static string T(string key, params object[] args) {
   var dict = IsZh ? Zh : En;
   string val;
   if (!dict.TryGetValue(key, out val)) {
    if (!En.TryGetValue(key, out val)) val = key;
   }
   return args != null && args.Length > 0 ? string.Format(val, args) : val;
  }

  public static bool VerifyCompleteness() {
   foreach (var k in Zh.Keys) {
    if (!En.ContainsKey(k)) return false;
   }
   foreach (var k in En.Keys) {
    if (!Zh.ContainsKey(k)) return false;
   }
   return true;
  }
 }

 sealed class TunnelState {
  public string TunnelId = "";
  public string ApiKey = "";
  public bool AutoConnect = true;
  public string VerifiedAt = "";
 }

 static class TunnelVault {
  static readonly byte[] Entropy = Encoding.UTF8.GetBytes("WebCodex.Desktop.TunnelVault.v1");

  public static string EncryptState(TunnelState state) {
   var json = Data.Json().Serialize(new Dictionary<string, object> {
    {"tunnelId", state.TunnelId ?? ""},
    {"apiKey", state.ApiKey ?? ""},
    {"autoConnect", state.AutoConnect},
    {"verifiedAt", state.VerifiedAt ?? ""}
   });
   var plain = Encoding.UTF8.GetBytes(json);
   var cipher = ProtectedData.Protect(plain, Entropy, DataProtectionScope.CurrentUser);
   return Convert.ToBase64String(cipher);
  }

  public static TunnelState DecryptState(string protectedBase64) {
   if (string.IsNullOrWhiteSpace(protectedBase64)) return null;
   var cipher = Convert.FromBase64String(protectedBase64);
   var plain = ProtectedData.Unprotect(cipher, Entropy, DataProtectionScope.CurrentUser);
   var obj = Data.Parse(Encoding.UTF8.GetString(plain));
   return new TunnelState {
    TunnelId = Data.S(obj, "tunnelId"),
    ApiKey = Data.S(obj, "apiKey"),
    AutoConnect = Data.B(obj, "autoConnect"),
    VerifiedAt = Data.S(obj, "verifiedAt")
   };
  }
 }

 static class Data {
  public static readonly string Root = FindRoot(AppDomain.CurrentDomain.BaseDirectory);
  static string FindRoot(string start) {
   for (var dir = new DirectoryInfo(start); dir != null; dir = dir.Parent) {
    if (File.Exists(Path.Combine(dir.FullName, "server.mjs")) && File.Exists(Path.Combine(dir.FullName, "windows", "desktop", "app.ico"))) {
     return dir.FullName;
    }
   }
   return start;
  }

  public static string SettingsFile { get { return Path.Combine(Root, "data", "desktop.json"); } }
  public static string Backend = "http://127.0.0.1:4317";

  public static JavaScriptSerializer Json() { return new JavaScriptSerializer { MaxJsonLength = 16000000 }; }
  public static Dictionary<string, object> Obj(object o) { return (Dictionary<string, object>)o; }
  public static Dictionary<string, object> Parse(string s) { return Obj(Json().DeserializeObject(s)); }
  public static object[] Arr(object o) { return o as object[] ?? new object[0]; }
  public static string S(Dictionary<string, object> o, string k) { return o != null && o.ContainsKey(k) && o[k] != null ? Convert.ToString(o[k]) : ""; }
  public static bool B(Dictionary<string, object> o, string k) { return o != null && o.ContainsKey(k) && o[k] is bool && (bool)o[k]; }

  public static Dictionary<string, object> ReadDesktopSettings() {
   try {
    if (File.Exists(SettingsFile)) return Parse(File.ReadAllText(SettingsFile, Encoding.UTF8));
   } catch {}
   return new Dictionary<string, object>();
  }

  public static void UpdateDesktopSettings(Action<Dictionary<string, object>> update) {
   var d = ReadDesktopSettings();
   update(d);
   var dir = Path.GetDirectoryName(SettingsFile);
   if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
   var tmp = SettingsFile + ".tmp";
   File.WriteAllText(tmp, Json().Serialize(d), new UTF8Encoding(false));
   File.Copy(tmp, SettingsFile, true);
   File.Delete(tmp);
  }

  public static Dictionary<string, object> Api(string route, string method = "GET", object body = null) {
   using (var c = route == "/health" ? new HealthClient() : new WebClient()) {
    c.Encoding = Encoding.UTF8;
    c.Proxy = null;
    try {
     if (method == "GET") return Parse(c.DownloadString(Backend + "/api" + route));
     c.Headers[HttpRequestHeader.ContentType] = "application/json";
     return Parse(c.UploadString(Backend + "/api" + route, method, body == null ? "{}" : Json().Serialize(body)));
    } catch (WebException e) {
     if (e.Response != null) {
      using (var r = new StreamReader(e.Response.GetResponseStream(), Encoding.UTF8)) {
       var raw = r.ReadToEnd();
       string err = null;
       try { err = S(Parse(raw), "error"); } catch {}
       if (!string.IsNullOrWhiteSpace(err)) throw new Exception(err);
      }
     }
     throw new Exception(I18n.IsZh ? "无法连接本机后台：" + e.Message : "Cannot reach local backend: " + e.Message);
    }
   }
  }

  sealed class HealthClient : WebClient {
   protected override WebRequest GetWebRequest(Uri address) {
    var req = base.GetWebRequest(address);
    req.Timeout = 1500;
    return req;
   }
  }

  public static string Q(string s) {
   return "\"" + Regex.Replace(s ?? "", @"(\\*)" + "\"", "$1$1\\\"") + Regex.Match(s ?? "", @"(\\+)$").Value + "\"";
  }

  public static string Run(string file, string args, int timeoutMs = 45000) {
   using (var p = new Process {
    StartInfo = new ProcessStartInfo(file, args) {
     UseShellExecute = false,
     CreateNoWindow = true,
     RedirectStandardOutput = true,
     RedirectStandardError = true,
     StandardOutputEncoding = Encoding.UTF8,
     StandardErrorEncoding = Encoding.UTF8,
     WorkingDirectory = Root
    }
   }) {
    p.Start();
    var stdout = p.StandardOutput.ReadToEndAsync();
    var stderr = p.StandardError.ReadToEndAsync();
    if (!p.WaitForExit(timeoutMs)) {
     try {
      using (var k = Process.Start(new ProcessStartInfo("taskkill.exe", "/PID " + p.Id + " /T /F") { UseShellExecute = false, CreateNoWindow = true })) {
       if (k != null) k.WaitForExit(5000);
      }
     } catch {}
     try { p.Kill(); } catch {}
     throw new Exception("Command timed out: " + Path.GetFileName(file));
    }
    Task.WaitAll(stdout, stderr);
    if (p.ExitCode != 0) throw new Exception(stderr.Result + stdout.Result);
    return stdout.Result;
   }
  }

  static string cachedNodePath;

  public static string Node() {
   if (!string.IsNullOrEmpty(cachedNodePath) && File.Exists(cachedNodePath)) return cachedNodePath;
   var candidates = new List<string>();
   var configured = Environment.GetEnvironmentVariable("WEBCODEX_NODE_BIN");
   if (!string.IsNullOrWhiteSpace(configured)) candidates.Add(configured);
   try { candidates.AddRange(Run("where.exe", "node.exe", 5000).Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries)); } catch {}
   var pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
   if (!string.IsNullOrWhiteSpace(pf)) candidates.Add(Path.Combine(pf, "nodejs", "node.exe"));
   var pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
   if (!string.IsNullOrWhiteSpace(pf86)) candidates.Add(Path.Combine(pf86, "nodejs", "node.exe"));
   var localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
   var appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
   if (!string.IsNullOrWhiteSpace(localApp)) {
    candidates.Add(Path.Combine(localApp, "Author Software", "nvm", ".nodejs", "node.exe"));
    candidates.Add(Path.Combine(localApp, "Volta", "bin", "node.exe"));
   }
   var nvmSymlink = Environment.GetEnvironmentVariable("NVM_SYMLINK");
   if (!string.IsNullOrWhiteSpace(nvmSymlink)) candidates.Add(Path.Combine(nvmSymlink, "node.exe"));
   foreach (var nvmDir in new[] { Environment.GetEnvironmentVariable("NVM_HOME"), string.IsNullOrWhiteSpace(appData) ? null : Path.Combine(appData, "nvm") }) {
    if (!string.IsNullOrWhiteSpace(nvmDir) && Directory.Exists(nvmDir)) {
     try { foreach (var d in Directory.GetDirectories(nvmDir)) candidates.Add(Path.Combine(d, "node.exe")); } catch {}
    }
   }
   if (!string.IsNullOrWhiteSpace(appData)) {
    var fnm = Path.Combine(appData, "fnm", "node-versions");
    if (Directory.Exists(fnm)) {
     try { foreach (var d in Directory.GetDirectories(fnm)) candidates.Add(Path.Combine(d, "installation", "node.exe")); } catch {}
    }
   }
   candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".cache", "codex-runtimes", "codex-primary-runtime", "dependencies", "node", "bin", "node.exe"));
   foreach (var p in candidates.Distinct()) {
    if (string.IsNullOrWhiteSpace(p) || !File.Exists(p)) continue;
    try {
     var v = Run(p, "--version", 5000).Trim();
     int major;
     if (v.StartsWith("v") && int.TryParse(v.Substring(1).Split('.')[0], out major) && major >= 20) {
      cachedNodePath = p;
      return p;
     }
    } catch {}
   }
   throw new Exception(I18n.IsZh ? "未找到可用的 Node.js 20+。请安装 Node.js 后重试。" : "Node.js 20+ was not found. Please install Node.js and retry.");
  }

  public static string SafeLog(string s, string key) {
   if (string.IsNullOrEmpty(s)) return s;
   if (!string.IsNullOrEmpty(key)) s = s.Replace(key, "[REDACTED]");
   return Regex.Replace(s, @"sk-[A-Za-z0-9_-]{12,}", "[REDACTED]");
  }

  public static string PickFolder(Window owner, string initial) {
   try {
    var picker = new ModernFolderPicker {
     Title = I18n.IsZh ? "选择本地项目目录" : "Select Local Project Folder",
     InitialPath = Directory.Exists(initial) ? initial : Root
    };
    return picker.Show(owner);
   } catch {
    using (var d = new Forms.FolderBrowserDialog {
     Description = I18n.IsZh ? "选择本地项目目录" : "Select Local Project Folder",
     SelectedPath = Directory.Exists(initial) ? initial : Root
    }) {
     return d.ShowDialog() == Forms.DialogResult.OK ? d.SelectedPath : null;
    }
   }
  }
 }

 sealed class ModernFolderPicker {
  public string Title;
  public string InitialPath;

  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
  static extern int SHCreateItemFromParsingName(string pszPath, IntPtr pbc, ref Guid riid, out IShellItem ppv);

  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
  class FileOpenDialogRCW {}

  [ComImport, Guid("d57c7288-d4ad-4768-be02-9d969532d960"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IFileOpenDialog {
   [PreserveSig] int Show(IntPtr parent);
   void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);
   void SetFileTypeIndex(uint iFileType);
   void GetFileTypeIndex(out uint piFileType);
   void Advise(IntPtr pfde, out uint pdwCookie);
   void Unadvise(uint dwCookie);
   void SetOptions(uint fos);
   void GetOptions(out uint pfos);
   void SetDefaultFolder(IShellItem psi);
   void SetFolder(IShellItem psi);
   void GetFolder(out IShellItem ppsi);
   void GetCurrentSelection(out IShellItem ppsi);
   void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
   void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
   void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
   void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
   void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
   void GetResult(out IShellItem ppsi);
  }

  [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItem {
   void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
   void GetParent(out IShellItem ppsi);
   void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);
  }

  public string Show(Window owner) {
   var dialog = (IFileOpenDialog)new FileOpenDialogRCW();
   try {
    uint opts;
    dialog.GetOptions(out opts);
    dialog.SetOptions(opts | 0x00000020 | 0x00000040 | 0x00000800); // FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST
    if (!string.IsNullOrEmpty(Title)) dialog.SetTitle(Title);
    if (!string.IsNullOrEmpty(InitialPath) && Directory.Exists(InitialPath)) {
     Guid iid = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe");
     IShellItem item;
     if (SHCreateItemFromParsingName(InitialPath, IntPtr.Zero, ref iid, out item) == 0 && item != null) {
      dialog.SetFolder(item);
     }
    }
    IntPtr hwnd = owner != null ? new System.Windows.Interop.WindowInteropHelper(owner).Handle : IntPtr.Zero;
    if (dialog.Show(hwnd) != 0) return null;
    IShellItem result;
    dialog.GetResult(out result);
    string path;
    result.GetDisplayName(0x80058000, out path); // SIGDN_FILESYSPATH
    return path;
   } finally {
    Marshal.FinalReleaseComObject(dialog);
   }
  }
 }

 static class SelfTest {
  public static int Run() {
   try {
    if (!I18n.VerifyCompleteness()) throw new Exception("I18n dictionary mismatch between zh and en");
    var sample = new TunnelState {
     TunnelId = "tunnel_selftest_123",
     ApiKey = "sk-selftest-secret-1234567890",
     AutoConnect = true,
     VerifiedAt = "2026-12-07T00:00:00Z"
    };
    var encrypted = TunnelVault.EncryptState(sample);
    if (encrypted.Contains(sample.ApiKey) || encrypted.Contains(sample.TunnelId)) {
     throw new Exception("Encrypted state leaked plaintext");
    }
    var decrypted = TunnelVault.DecryptState(encrypted);
    if (decrypted == null || decrypted.TunnelId != sample.TunnelId || decrypted.ApiKey != sample.ApiKey || !decrypted.AutoConnect) {
     throw new Exception("DPAPI round-trip mismatch");
    }
    if (Data.SafeLog("auth sk-1234567890abcdef", "sk-1234567890abcdef").Contains("sk-")) {
     throw new Exception("Secret redaction failed");
    }
    var node = Data.Node();
    File.WriteAllText(
     Path.Combine(Data.Root, "windows", "desktop", "self-test.json"),
     Data.Json().Serialize(new {
      result = "PASS",
      i18n = "PASS",
      dpapi_roundtrip = "PASS",
      secret_redaction = "PASS",
      node = node
     }),
     new UTF8Encoding(false)
    );
    return 0;
   } catch (Exception e) {
    File.WriteAllText(
     Path.Combine(Data.Root, "windows", "desktop", "self-test.json"),
     Data.Json().Serialize(new { result = "FAIL", error = e.Message }),
     new UTF8Encoding(false)
    );
    return 1;
   }
  }
 }
}
