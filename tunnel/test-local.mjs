import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webcodex-tunnel-probe-'));
const urlFile = path.join(tmp, 'proxy.json');

function resolveTunnelBinary() {
  if (process.env.WEBCODEX_TUNNEL_BIN && fs.existsSync(process.env.WEBCODEX_TUNNEL_BIN)) {
    return process.env.WEBCODEX_TUNNEL_BIN;
  }
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(ROOT, 'windows', 'bin', 'tunnel-client.exe'),
          path.join(HERE, 'bin', 'tunnel-client.exe'),
        ]
      : [
          path.join(ROOT, 'linux', 'bin', 'tunnel-client'),
          path.join(HERE, 'bin', 'tunnel-client'),
        ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return process.platform === 'win32' ? 'tunnel-client.exe' : 'tunnel-client';
}

const binary = resolveTunnelBinary();
const mcpScript = path.join(HERE, 'mcp-server.mjs');
const command = `"${process.execPath.replaceAll('\\', '/')}" "${mcpScript.replaceAll('\\', '/')}"`;

const child = spawn(
  binary,
  [
    'dev',
    'proxy',
    '--backend',
    'go',
    '--mcp-command',
    command,
    '--listen',
    '127.0.0.1:0',
    '--health-listen-addr',
    '127.0.0.1:0',
    '--duration',
    '30s',
    '--url-file',
    urlFile,
  ],
  {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);

let diagnostics = '';
child.stdout.on('data', (b) => {
  diagnostics = (diagnostics + b).slice(-6000);
});
child.stderr.on('data', (b) => {
  diagnostics = (diagnostics + b).slice(-6000);
});
child.on('error', (e) => {
  diagnostics = e.message;
});

try {
  for (let i = 0; !fs.existsSync(urlFile) && i < 100; i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!fs.existsSync(urlFile)) {
    throw new Error(`Official local proxy did not become ready: ${diagnostics}`);
  }
  const p = JSON.parse(fs.readFileSync(urlFile, 'utf8'));
  let id = 0;

  async function rpc(method, params, notification = false) {
    const r = await fetch(p.mcp_url, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        ...(!notification ? { id: ++id } : {}),
        method,
        params,
      }),
    });
    if (!r.ok) {
      throw new Error(`HTTP ${r.status}: ${await r.text()}`);
    }
    return notification ? null : r.json();
  }

  const init = await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'webcodex-probe', version: '1.0.0' },
  });
  if (init.error) throw new Error(JSON.stringify(init.error));
  await rpc('notifications/initialized', {}, true);

  const listed = await rpc('tools/list', {});
  const toolCount = listed.result?.tools?.length || 0;
  if (toolCount !== 14) {
    throw new Error(`Expected 14 MCP tools, got ${toolCount}`);
  }

  const info = await rpc('tools/call', { name: 'server_info', arguments: {} });
  if (info.result?.isError || info.result?.structuredContent?.backend_online !== true) {
    throw new Error('Local backend is offline. Start windows/web-codex.exe, run web-codex up, or run node server.mjs first.');
  }

  const projects = await rpc('tools/call', { name: 'list_projects', arguments: {} });
  if (projects.result?.isError) {
    throw new Error('list_projects failed');
  }

  const health = await fetch(p.health_url);
  if (!health.ok) {
    throw new Error(`Official client health endpoint failed: ${health.status}`);
  }

  console.log(
    JSON.stringify(
      {
        local_test: 'PASS',
        official_client: 'tunnel-client dev proxy',
        initialize: true,
        tool_count: toolCount,
        backend_online: true,
        global_write_enabled: info.result.structuredContent.global_write_enabled,
        projects: projects.result.structuredContent.projects,
        readiness_http: health.status,
      },
      null,
      2,
    ),
  );
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  if (child.exitCode === null) {
    await new Promise((r) => {
      child.once('exit', r);
      child.kill();
    });
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}
