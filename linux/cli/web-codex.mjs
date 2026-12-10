#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LinuxTunnelVault, redactSecret } from '../vault.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LINUX_DIR = path.resolve(HERE, '..');
const ROOT = path.resolve(LINUX_DIR, '..');
const DATA_DIR = process.env.WEBCODEX_DATA_DIR
  ? path.resolve(process.env.WEBCODEX_DATA_DIR)
  : path.join(ROOT, 'data');
const BACKEND_URL = (process.env.WEBCODEX_BACKEND_URL || 'http://127.0.0.1:4317').replace(/\/+$/, '');
const HEALTH_URL = (process.env.WEBCODEX_TUNNEL_HEALTH_URL || 'http://127.0.0.1:4318/readyz');
const TUNNEL_PID_FILE = path.join(DATA_DIR, 'tunnel.pid');
const TUNNEL_LOG_FILE = path.join(DATA_DIR, 'tunnel.log');
const SERVER_LOG_FILE = path.join(DATA_DIR, 'server.log');
const TUNNEL_RELEASE = 'v0.0.20';

const vault = new LinuxTunnelVault(DATA_DIR);

// ANSI color helpers (disabled automatically if NO_COLOR is set)
const useColor = !process.env.NO_COLOR;
const C = {
  reset: useColor ? '\x1b[0m' : '',
  bold: useColor ? '\x1b[1m' : '',
  dim: useColor ? '\x1b[2m' : '',
  gray: useColor ? '\x1b[90m' : '',
  red: useColor ? '\x1b[31m' : '',
  green: useColor ? '\x1b[32m' : '',
  yellow: useColor ? '\x1b[33m' : '',
  blue: useColor ? '\x1b[34m' : '',
  cyan: useColor ? '\x1b[36m' : '',
};

let lang = detectLang();
function detectLang() {
  const env = (process.env.WEBCODEX_LANG || process.env.LC_ALL || process.env.LANG || '').toLowerCase();
  return env.startsWith('zh') ? 'zh' : 'en';
}

const MSG = {
  zh: {
    online: 'åœ¨çº¿',
    offline: 'ç¦»çº¿',
    ready: 'å·²å°±ç»ª',
    disconnected: 'æœªè¿žæŽ¥',
    readonly: 'åªè¯»',
    readwrite: 'è¯»å†™',
    super: 'è¶…çº§',
    backendStarted: 'æœ¬åœ°åŽå°æœåŠ¡å·²å¯åŠ¨',
    backendStopped: 'æœ¬åœ°åŽå°æœåŠ¡å·²åœæ­¢',
    tunnelStarted: 'éš§é“å·²å°±ç»ªï¼ŒçŠ¶æ€å·²é€šè¿‡ AES-256-GCM å¯†æ–‡ä¿å­˜ã€‚',
    tunnelStopped: 'éš§é“å·²æ–­å¼€ã€‚',
    tunnelCleared: 'å·²æ¸…é™¤å¯†æ–‡éš§é“çŠ¶æ€ã€‚',
    noProjects: 'å°šæœªæŒ‚è½½ä»»ä½•æœ¬åœ°é¡¹ç›®ã€‚ä½¿ç”¨ `web-codex projects add <ç›®å½•>` æ·»åŠ ï¼ˆé»˜è®¤åªè¯»ï¼‰ã€‚',
    noActivity: 'æš‚æ— æ“ä½œæ—¥å¿—ã€‚',
    noDiff: 'è¯¥è®°å½•æ²¡æœ‰å¯ç”¨çš„æ–‡æœ¬ Diff å¿«ç…§ã€‚',
    help: `web-codex Linux å‘½ä»¤è¡ŒæŽ§åˆ¶å°

ç”¨æ³•: web-codex [--lang zh|en] <å‘½ä»¤> [å‚æ•°]

æœåŠ¡ä¸ŽçŠ¶æ€:
  up | start                        å¯åŠ¨æœ¬åœ°åŽå°æœåŠ¡ï¼Œå¹¶è‡ªåŠ¨é‡è¿žå·²å¯†æ–‡ä¿å­˜çš„éš§é“
  down | stop                       åœæ­¢æ‰˜ç®¡çš„éš§é“å’Œæœ¬åœ°åŽå°æœåŠ¡
  status                            æŸ¥çœ‹åŽå°ã€éš§é“ã€å…¨å±€å†™å¼€å…³ä¸Žå·²æŒ‚è½½é¡¹ç›®çŠ¶æ€
  write <on|off>                    å¼€å¯æˆ–å…³é—­å…¨å±€æ–‡ä»¶ä¿®æ”¹æ€»å¼€å…³

å¤šé¡¹ç›®ç®¡ç†:
  projects list                     åˆ—å‡ºæ‰€æœ‰æŒ‚è½½é¡¹ç›®åŠæƒé™æ¡£ä½
  projects add <ç›®å½•> [--id <id>] [--name <å>] [--mode readonly|readwrite|super]
                                    æŒ‚è½½æ–°é¡¹ç›®ï¼ˆæœªæŒ‡å®š --mode æ—¶é»˜è®¤åªè¯»ï¼‰
  projects mode <id> <readonly|readwrite|super>
                                    åˆ‡æ¢é¡¹ç›®ä¸‰æ®µå¼æƒé™ï¼ˆç°:åªè¯» / è“:è¯»å†™ / ç»¿:è¶…çº§ï¼‰
  projects remove <id>              ä»Žåˆ—è¡¨ç§»é™¤é¡¹ç›®ï¼ˆä¸åˆ é™¤ç£ç›˜æ–‡ä»¶ï¼‰

OpenAI Secure MCP Tunnel:
  tunnel install                    è‡ªåŠ¨ä¸‹è½½å¹¶å®‰è£…å®˜æ–¹ Linux tunnel-client
  tunnel connect [--id tunnel_...]  è¿žæŽ¥éš§é“ï¼ˆæ— å›žæ˜¾è¾“å…¥ API Keyï¼ŒæˆåŠŸåŽå¯†æ–‡ä¿å­˜ï¼‰
  tunnel disconnect                 æ–­å¼€éš§é“
  tunnel status                     æŸ¥çœ‹éš§é“å°±ç»ªä¸Žå¯†æ–‡ä¿å­˜çŠ¶æ€
  tunnel test                       è¿è¡Œå®˜æ–¹æœ¬åœ°ä»£ç†ç«¯åˆ°ç«¯é“¾è·¯è‡ªæ£€ï¼ˆå…å¯†é’¥ï¼‰
  tunnel clear                      æ¸…é™¤å¯†æ–‡ä¿å­˜çš„éš§é“å‡­æ®

å®¡è®¡æ—¥å¿—ä¸Ž Diff:
  activity [--project <id>] [--filter all|changes|blocked] [--limit 20]
                                    æŸ¥çœ‹å®žæ—¶ MCP æ“ä½œå®¡è®¡è®°å½•
  diff [<id> | --latest]            å½©è‰²é«˜äº®æŸ¥çœ‹æŒ‡å®šï¼ˆæˆ–æœ€è¿‘ä¸€æ¬¡ï¼‰ä¿®æ”¹è®°å½•çš„ Unified Diff

åŽå°å¸¸é©»æœåŠ¡:
  systemd install                   å®‰è£…å¹¶å¯ç”¨ç”¨æˆ·çº§ systemd æœåŠ¡ (~/.config/systemd/user/web-codex.service)
  systemd uninstall                 åœæ­¢å¹¶ç§»é™¤ç”¨æˆ·çº§ systemd æœåŠ¡`,
  },
  en: {
    online: 'Online',
    offline: 'Offline',
    ready: 'Ready',
    disconnected: 'Disconnected',
    readonly: 'Read-Only',
    readwrite: 'Read-Write',
    super: 'Super',
    backendStarted: 'Local backend started',
    backendStopped: 'Local backend stopped',
    tunnelStarted: 'Tunnel is ready. Encrypted state saved via AES-256-GCM.',
    tunnelStopped: 'Tunnel disconnected.',
    tunnelCleared: 'Cleared encrypted tunnel state.',
    noProjects: 'No projects mounted yet. Run `web-codex projects add <dir>` (defaults to Read-Only).',
    noActivity: 'No activity recorded yet.',
    noDiff: 'No text diff snapshot is available for this record.',
    help: `web-codex Linux CLI Console

Usage: web-codex [--lang zh|en] <command> [args]

Service & Status:
  up | start                        Start local backend and auto-reconnect saved encrypted tunnel
  down | stop                       Stop managed tunnel and local backend
  status                            Show backend, tunnel, global write switch, and mounted projects
  write <on|off>                    Toggle global write master switch

Multi-Project Management:
  projects list                     List mounted projects and their permission modes
  projects add <dir> [--id <id>] [--name <name>] [--mode readonly|readwrite|super]
                                    Mount a project (defaults to readonly)
  projects mode <id> <readonly|readwrite|super>
                                    Switch permission mode (Gray:readonly / Blue:readwrite / Green:super)
  projects remove <id>              Unregister a project (files on disk are untouched)

OpenAI Secure MCP Tunnel:
  tunnel install                    Download & install official Linux tunnel-client binary
  tunnel connect [--id tunnel_...]  Connect tunnel (hidden API key input; saves encrypted state on success)
  tunnel disconnect                 Stop managed tunnel process
  tunnel status                     Check tunnel readiness and saved vault status
  tunnel test                       Run local official tunnel-client proxy probe (no API key needed)
  tunnel clear                      Clear encrypted tunnel credentials

Audit Log & Diff:
  activity [--project <id>] [--filter all|changes|blocked] [--limit 20]
                                    List recent MCP tool activity and +N/-M stats
  diff [<id> | --latest]            Display ANSI color-highlighted Unified Diff for a write record

Daemon / systemd:
  systemd install                   Install & enable user-level systemd service
  systemd uninstall                 Disable & remove user-level systemd service`,
  },
};

const t = (k) => (MSG[lang] && MSG[lang][k]) || MSG.en[k] || k;

function modeBadge(mode) {
  if (mode === 'super') return `${C.green}${C.bold}[${t('super')}]${C.reset}`;
  if (mode === 'readwrite') return `${C.blue}${C.bold}[${t('readwrite')}]${C.reset}`;
  return `${C.gray}${C.bold}[${t('readonly')}]${C.reset}`;
}

async function api(route, method = 'GET', body) {
  const res = await fetch(`${BACKEND_URL}/api${route}`, {
    method,
    signal: AbortSignal.timeout(10000),
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed = {};
  try {
    parsed = JSON.parse(text);
  } catch {}
  if (!res.ok) {
    throw new Error(parsed.error || `HTTP ${res.status}`);
  }
  return parsed;
}

async function isBackendOnline() {
  try {
    const h = await api('/health');
    return h.ok === true && h.service === 'web-codex';
  } catch {
    return false;
  }
}

async function isTunnelReady() {
  try {
    const r = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(1200) });
    return r.ok;
  } catch {
    return false;
  }
}

function resolveTunnelBinary() {
  if (process.env.WEBCODEX_TUNNEL_BIN && fs.existsSync(process.env.WEBCODEX_TUNNEL_BIN)) {
    return process.env.WEBCODEX_TUNNEL_BIN;
  }
  const localBin =
    process.platform === 'win32'
      ? path.join(ROOT, 'windows', 'bin', 'tunnel-client.exe')
      : path.join(LINUX_DIR, 'bin', 'tunnel-client');
  if (fs.existsSync(localBin)) return localBin;
  return null;
}

async function startBackend() {
  if (await isBackendOnline()) return false;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const out = fs.openSync(SERVER_LOG_FILE, 'a');
  const port = new URL(BACKEND_URL).port || '4317';
  const child = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', out, out],
    env: { ...process.env, PORT: String(port), WEBCODEX_DATA_DIR: DATA_DIR },
  });
  child.unref();
  fs.closeSync(out);

  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 150));
    if (await isBackendOnline()) return true;
  }
  throw new Error(`Backend failed to start. Check ${SERVER_LOG_FILE}`);
}

function stopManagedTunnel() {
  if (!fs.existsSync(TUNNEL_PID_FILE)) return false;
  const pid = Number(fs.readFileSync(TUNNEL_PID_FILE, 'utf8').trim());
  try {
    fs.unlinkSync(TUNNEL_PID_FILE);
  } catch {}
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    if (process.platform !== 'win32') {
      process.kill(-pid, 'SIGTERM');
    } else {
      process.kill(pid, 'SIGTERM');
    }
    return true;
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
      return true;
    } catch {
      return false;
    }
  }
}

function promptLine(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

function promptSecret(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      promptLine('').then(resolve);
      return;
    }
    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    let value = '';
    function onData(chunk) {
      const str = chunk.toString('utf8');
      for (const ch of str) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(Boolean(wasRaw));
          stdin.pause();
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(value.trim());
          return;
        }
        if (ch === '\u0003') {
          stdin.setRawMode(Boolean(wasRaw));
          process.stdout.write('\n');
          process.exit(130);
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) value = value.slice(0, -1);
        } else {
          value += ch;
        }
      }
    }
    stdin.on('data', onData);
  });
}

async function runTunnelCliSync(clientBin, args, apiKey) {
  return await new Promise((resolve, reject) => {
    const env = { ...process.env, CONTROL_PLANE_API_KEY: apiKey };
    delete env.OPENAI_API_KEY;
    delete env.OPENAI_ADMIN_KEY;
    const child = spawn(clientBin, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let combined = '';
    child.stdout.on('data', (d) => (combined += d.toString('utf8')));
    child.stderr.on('data', (d) => (combined += d.toString('utf8')));
    child.on('error', (e) => reject(e));
    child.on('close', (code) => {
      if (code === 0) resolve(redactSecret(combined, apiKey));
      else reject(new Error(redactSecret(combined || `tunnel-client exited with ${code}`, apiKey)));
    });
  });
}

async function connectTunnel(tunnelId, apiKey, saveOnSuccess = true) {
  const clientBin = resolveTunnelBinary();
  if (!clientBin) {
    throw new Error('tunnel-client binary not found. Run `web-codex tunnel install` first.');
  }
  if (!/^tunnel_[a-zA-Z0-9_-]+$/.test(tunnelId || '')) {
    throw new Error('Invalid Tunnel ID (expected format: tunnel_...).');
  }
  if (!apiKey) {
    throw new Error('Runtime API key is required.');
  }

  await startBackend();
  stopManagedTunnel();

  const profileDir = path.join(ROOT, 'tunnel', 'profiles');
  fs.mkdirSync(profileDir, { recursive: true });
  const mcpCmd = `"${process.execPath.replaceAll('\\', '/')}" "${path.join(ROOT, 'tunnel', 'mcp-server.mjs').replaceAll('\\', '/')}"`;
  const healthAddr = new URL(HEALTH_URL).host;

  await runTunnelCliSync(
    clientBin,
    [
      'init',
      '--sample',
      'sample_mcp_stdio_local',
      '--profile',
      'web-codex',
      '--profile-dir',
      profileDir,
      '--tunnel-id',
      tunnelId,
      '--mcp-command',
      mcpCmd,
      '--control-plane-api-key-ref',
      'env:CONTROL_PLANE_API_KEY',
      '--health-listen-addr',
      healthAddr,
      '--force',
    ],
    apiKey,
  );

  await runTunnelCliSync(
    clientBin,
    ['doctor', '--profile', 'web-codex', '--profile-dir', profileDir, '--explain'],
    apiKey,
  );

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const logFd = fs.openSync(TUNNEL_LOG_FILE, 'a');
  const env = { ...process.env, CONTROL_PLANE_API_KEY: apiKey };
  delete env.OPENAI_API_KEY;
  delete env.OPENAI_ADMIN_KEY;

  const child = spawn(clientBin, ['run', '--profile', 'web-codex', '--profile-dir', profileDir], {
    cwd: ROOT,
    detached: true,
    env,
    stdio: ['ignore', logFd, logFd],
  });
  child.unref();
  fs.closeSync(logFd);
  fs.writeFileSync(TUNNEL_PID_FILE, String(child.pid), 'utf8');

  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await isTunnelReady()) {
      if (saveOnSuccess) {
        vault.saveState({ tunnelId, apiKey, autoConnect: true });
      }
      return true;
    }
  }
  throw new Error(`Tunnel did not become ready within 15s. Check ${TUNNEL_LOG_FILE}`);
}

async function installLinuxTunnelClient() {
  if (process.platform !== 'linux') {
    throw new Error('`tunnel install` is intended for Linux. On Windows, tunnel-client.exe lives in windows/bin/.');
  }
  const archMap = { x64: 'amd64', arm64: 'arm64' };
  const arch = archMap[process.arch];
  if (!arch) {
    throw new Error(`Unsupported Linux architecture: ${process.arch}`);
  }
  const asset = `tunnel-client-${TUNNEL_RELEASE}-linux-${arch}.tar.gz`;
  const url = `https://github.com/openai/tunnel-client/releases/download/${TUNNEL_RELEASE}/${asset}`;
  const binDir = path.join(LINUX_DIR, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'webcodex-tc-'));
  const archive = path.join(tmpDir, asset);
  try {
    console.log(`Downloading ${url} ...`);
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(archive, buf);
    execFileSync('tar', ['-xzf', archive, '-C', tmpDir]);
    const extracted = fs.readdirSync(tmpDir, { recursive: true }).find((f) => path.basename(String(f)) === 'tunnel-client');
    if (!extracted) throw new Error('tunnel-client binary not found in archive.');
    const dest = path.join(binDir, 'tunnel-client');
    fs.copyFileSync(path.join(tmpDir, String(extracted)), dest);
    fs.chmodSync(dest, 0o755);
    console.log(`${C.green}Installed:${C.reset} ${dest}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function renderColoredDiff(diffText) {
  if (!diffText || !diffText.trim()) {
    console.log(`${C.dim}${t('noDiff')}${C.reset}`);
    return;
  }
  for (const line of diffText.replace(/\r\n/g, '\n').split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) {
      console.log(`${C.bold}${line}${C.reset}`);
    } else if (line.startsWith('@@')) {
      console.log(`${C.cyan}${line}${C.reset}`);
    } else if (line.startsWith('+')) {
      console.log(`${C.green}${line}${C.reset}`);
    } else if (line.startsWith('-')) {
      console.log(`${C.red}${line}${C.reset}`);
    } else {
      console.log(`${C.dim}${line}${C.reset}`);
    }
  }
}

function parseFlags(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        flags[k] = next;
        i++;
      } else {
        flags[k] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

async function cmdStatus() {
  const backendOk = await isBackendOnline();
  const tunnelOk = await isTunnelReady();
  console.log(`${C.bold}web-codex${C.reset} (${BACKEND_URL})`);
  console.log(`  Backend : ${backendOk ? `${C.green}â— ${t('online')}${C.reset}` : `${C.red}â—‹ ${t('offline')}${C.reset}`}`);
  console.log(`  Tunnel  : ${tunnelOk ? `${C.green}âœ“ ${t('ready')}${C.reset}` : `${C.gray}â—‹ ${t('disconnected')}${C.reset}`}${vault.hasSavedState() ? ` ${C.dim}(encrypted state saved)${C.reset}` : ''}`);
  if (!backendOk) return;
  const st = await api('/state');
  console.log(`  Writes  : ${st.globalWriteEnabled ? `${C.green}ON${C.reset}` : `${C.yellow}OFF${C.reset}`}`);
  if (st.lastMcpCallAt) console.log(`  Last MCP: ${C.cyan}${st.lastMcpCallAt}${C.reset}`);
  console.log('');
  if (!st.projects.length) {
    console.log(`  ${C.dim}${t('noProjects')}${C.reset}`);
    return;
  }
  for (const p of st.projects) {
    const git = p.gitBranch ? ` ${C.cyan}(git:${p.gitBranch})${C.reset}` : '';
    console.log(`  ${modeBadge(p.mode)} ${C.bold}${p.name}${C.reset} ${C.dim}[${p.id}]${C.reset}${git}`);
    console.log(`      ${C.dim}${p.directory}${C.reset}`);
  }
}

async function cmdSystemd(action) {
  const unitDir = path.join(os.homedir(), '.config', 'systemd', 'user');
  const unitFile = path.join(unitDir, 'web-codex.service');
  const legacyUnitFile = path.join(unitDir, 'webcodex.service');
  if (action === 'install') {
    fs.mkdirSync(unitDir, { recursive: true });
    if (fs.existsSync(legacyUnitFile)) {
      try {
        execFileSync('systemctl', ['--user', 'disable', '--now', 'webcodex.service'], { stdio: 'ignore' });
      } catch {}
      try {
        fs.unlinkSync(legacyUnitFile);
      } catch {}
    }
    const unit = [
      '[Unit]',
      'Description=web-codex Local Multi-Project MCP Service',
      'After=network-online.target',
      '',
      '[Service]',
      'Type=oneshot',
      'RemainAfterExit=yes',
      `WorkingDirectory=${ROOT}`,
      `ExecStart=${process.execPath} ${path.join(LINUX_DIR, 'cli', 'web-codex.mjs')} up`,
      `ExecStop=${process.execPath} ${path.join(LINUX_DIR, 'cli', 'web-codex.mjs')} down`,
      '',
      '[Install]',
      'WantedBy=default.target',
      '',
    ].join('\n');
    fs.writeFileSync(unitFile, unit, 'utf8');
    console.log(`${C.green}Created:${C.reset} ${unitFile}`);
    try {
      execFileSync('systemctl', ['--user', 'daemon-reload'], { stdio: 'inherit' });
      execFileSync('systemctl', ['--user', 'enable', '--now', 'web-codex.service'], { stdio: 'inherit' });
    } catch {
      console.log('Run: systemctl --user daemon-reload && systemctl --user enable --now web-codex.service');
    }
  } else if (action === 'uninstall') {
    for (const svc of ['web-codex.service', 'webcodex.service']) {
      try {
        execFileSync('systemctl', ['--user', 'disable', '--now', svc], { stdio: 'ignore' });
      } catch {}
    }
    if (fs.existsSync(unitFile)) fs.unlinkSync(unitFile);
    if (fs.existsSync(legacyUnitFile)) fs.unlinkSync(legacyUnitFile);
    console.log(`Removed ${unitFile}`);
  } else {
    throw new Error('Usage: web-codex systemd <install|uninstall>');
  }
}

async function main() {
  const { positional, flags } = parseFlags(process.argv.slice(2));
  if (flags.lang === 'zh' || flags.lang === 'en') lang = flags.lang;
  const [cmd, sub, ...rest] = positional;

  if (!cmd || cmd === 'help' || flags.help || flags.h) {
    console.log(t('help'));
    return;
  }

  if (cmd === 'up' || cmd === 'start') {
    await startBackend();
    console.log(`${C.green}âœ“${C.reset} ${t('backendStarted')} (${BACKEND_URL})`);
    if (vault.hasSavedState() && !(await isTunnelReady())) {
      try {
        const saved = vault.loadState();
        if (saved && saved.autoConnect && saved.tunnelId && saved.apiKey) {
          await connectTunnel(saved.tunnelId, saved.apiKey, false);
          console.log(`${C.green}âœ“${C.reset} ${t('tunnelStarted')}`);
        }
      } catch (e) {
        console.error(`${C.yellow}! Auto-connect tunnel failed:${C.reset} ${e.message}`);
      }
    }
    return;
  }

  if (cmd === 'down' || cmd === 'stop') {
    if (stopManagedTunnel()) console.log(`${C.gray}â—‹${C.reset} ${t('tunnelStopped')}`);
    if (await isBackendOnline()) {
      await api('/shutdown', 'POST');
      console.log(`${C.gray}â—‹${C.reset} ${t('backendStopped')}`);
    }
    return;
  }

  if (cmd === 'status') {
    await cmdStatus();
    return;
  }

  if (cmd === 'write') {
    if (sub !== 'on' && sub !== 'off') throw new Error('Usage: web-codex write <on|off>');
    const res = await api('/settings', 'POST', { globalWriteEnabled: sub === 'on' });
    console.log(`Global write switch: ${res.globalWriteEnabled ? `${C.green}ON${C.reset}` : `${C.yellow}OFF${C.reset}`}`);
    return;
  }

  if (cmd === 'projects' || cmd === 'project') {
    if (!sub || sub === 'list' || sub === 'ls') {
      const st = await api('/state');
      if (!st.projects.length) {
        console.log(t('noProjects'));
        return;
      }
      for (const p of st.projects) {
        console.log(`${modeBadge(p.mode)} ${C.bold}${p.id}${C.reset}  ${p.name}  ${C.dim}${p.directory}${C.reset}`);
      }
      return;
    }
    if (sub === 'add') {
      const dir = rest[0];
      if (!dir) throw new Error('Usage: web-codex projects add <directory> [--id <id>] [--name <name>] [--mode readonly|readwrite|super]');
      const created = await api('/projects', 'POST', {
        directory: path.resolve(dir),
        id: flags.id,
        name: flags.name,
        mode: flags.mode || 'readonly',
      });
      const p = created.project;
      console.log(`${C.green}âœ“${C.reset} Added ${modeBadge(p.mode)} ${C.bold}${p.id}${C.reset} -> ${p.directory}`);
      return;
    }
    if (sub === 'mode') {
      const [id, mode] = rest;
      if (!id || !mode) throw new Error('Usage: web-codex projects mode <id> <readonly|readwrite|super>');
      const res = await api(`/projects/${encodeURIComponent(id)}`, 'PUT', { mode });
      console.log(`${C.green}âœ“${C.reset} Updated ${C.bold}${res.project.id}${C.reset} -> ${modeBadge(res.project.mode)}`);
      return;
    }
    if (sub === 'remove' || sub === 'rm') {
      const id = rest[0];
      if (!id) throw new Error('Usage: web-codex projects remove <id>');
      await api(`/projects/${encodeURIComponent(id)}`, 'DELETE');
      console.log(`${C.green}âœ“${C.reset} Removed ${id}`);
      return;
    }
    throw new Error(`Unknown projects subcommand: ${sub}`);
  }

  if (cmd === 'tunnel') {
    if (sub === 'install') {
      await installLinuxTunnelClient();
      return;
    }
    if (sub === 'connect') {
      let tid = typeof flags.id === 'string' ? flags.id : process.env.CONTROL_PLANE_TUNNEL_ID || '';
      let key = process.env.CONTROL_PLANE_API_KEY || '';
      if (!key && vault.hasSavedState()) {
        try {
          const saved = vault.loadState();
          if (saved) {
            if (!tid) tid = saved.tunnelId;
            key = saved.apiKey;
          }
        } catch {}
      }
      if (!tid) tid = await promptLine('Tunnel ID (tunnel_...): ');
      if (!key) key = await promptSecret('Runtime API Key (hidden): ');
      await connectTunnel(tid, key, true);
      console.log(`${C.green}âœ“${C.reset} ${t('tunnelStarted')}`);
      return;
    }
    if (sub === 'disconnect') {
      stopManagedTunnel();
      console.log(`${C.gray}â—‹${C.reset} ${t('tunnelStopped')}`);
      return;
    }
    if (sub === 'clear') {
      vault.clearState();
      console.log(`${C.green}âœ“${C.reset} ${t('tunnelCleared')}`);
      return;
    }
    if (sub === 'status') {
      const ready = await isTunnelReady();
      console.log(`Tunnel  : ${ready ? `${C.green}âœ“ ${t('ready')}${C.reset}` : `${C.gray}â—‹ ${t('disconnected')}${C.reset}`}`);
      console.log(`Vault   : ${vault.hasSavedState() ? `${C.green}Encrypted state saved${C.reset}` : `${C.dim}Empty${C.reset}`}`);
      console.log(`Binary  : ${resolveTunnelBinary() || '(not installed â€” run `web-codex tunnel install`)'}`);
      return;
    }
    if (sub === 'test') {
      execFileSync(process.execPath, [path.join(ROOT, 'tunnel', 'test-local.mjs')], {
        stdio: 'inherit',
        env: { ...process.env, WEBCODEX_BACKEND_URL: BACKEND_URL },
      });
      return;
    }
    throw new Error(`Unknown tunnel subcommand: ${sub}`);
  }

  if (cmd === 'activity' || cmd === 'log' || cmd === 'logs') {
    const qs = new URLSearchParams();
    qs.set('limit', String(flags.limit || 20));
    if (flags.filter) qs.set('filter', String(flags.filter));
    if (flags.project) qs.set('projectId', String(flags.project));
    const res = await api(`/activity?${qs.toString()}`);
    if (!res.items.length) {
      console.log(t('noActivity'));
      return;
    }
    for (const item of res.items) {
      const time = (item.at || '').slice(11, 19);
      const stat =
        item.stats && (item.stats.added || item.stats.removed)
          ? ` ${C.green}+${item.stats.added}${C.reset} ${C.red}-${item.stats.removed}${C.reset}`
          : '';
      const diffHint = item.hasDiff ? ` ${C.cyan}[diff:${item.id.slice(0, 8)}]${C.reset}` : '';
      const statusCol = item.status === 'ok' ? (item.category === 'write' ? C.blue : C.dim) : item.status === 'blocked' ? C.yellow : C.red;
      console.log(`${C.dim}${time}${C.reset} ${statusCol}[${item.status}/${item.category}]${C.reset} ${C.bold}${item.projectName}${C.reset} Â· ${item.tool} ${C.dim}${item.target || ''}${C.reset}${stat}${diffHint}`);
    }
    return;
  }

  if (cmd === 'diff') {
    let targetId = sub;
    if (!targetId || flags.latest) {
      const res = await api('/activity?filter=changes&limit=50');
      const first = res.items.find((i) => i.hasDiff);
      if (!first) {
        console.log(t('noDiff'));
        return;
      }
      targetId = first.id;
    } else if (targetId.length < 36) {
      const res = await api('/activity?limit=150');
      const match = res.items.find((i) => i.id.startsWith(targetId));
      if (match) targetId = match.id;
    }
    const detail = await api(`/activity/${encodeURIComponent(targetId)}`);
    const item = detail.item;
    console.log(`${C.bold}${item.projectName} Â· ${item.tool}${C.reset} ${C.dim}(${item.at})${C.reset}`);
    if (item.target) console.log(`${C.dim}${item.target}${C.reset}`);
    console.log('');
    renderColoredDiff(item.diff);
    return;
  }

  if (cmd === 'systemd') {
    await cmdSystemd(sub);
    return;
  }

  throw new Error(`Unknown command: ${cmd}. Run 'web-codex help'.`);
}

main().catch((err) => {
  console.error(`${C.red}Error:${C.reset} ${err.message}`);
  process.exit(1);
});
