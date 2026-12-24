import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'linux', 'cli', 'web-codex.mjs');

async function startTestBackend(port, dataDir) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), WEBCODEX_DATA_DIR: dataDir },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return { child, baseUrl };
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error('Test backend failed to start');
}

function createMcpClient(backendUrl) {
  const child = spawn(process.execPath, [path.join(ROOT, 'tunnel', 'mcp-server.mjs')], {
    cwd: ROOT,
    env: { ...process.env, WEBCODEX_BACKEND_URL: backendUrl },
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let buf = '';
  let nextId = 1;
  const waiters = new Map();

  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id && waiters.has(msg.id)) {
        const resolve = waiters.get(msg.id);
        waiters.delete(msg.id);
        resolve(msg);
      }
    }
  });

  return {
    rpc(method, params) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiters.delete(id);
          reject(new Error(`RPC timeout: ${method}`));
        }, 10000);
        waiters.set(id, (msg) => {
          clearTimeout(timer);
          resolve(msg);
        });
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      });
    },
    close() {
      try { child.kill(); } catch {}
    },
  };
}

test('single backend serves HTTP API, MCP stdio (14 tools), activity diffs, and Linux CLI', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webcodex-int-'));
  const projDir = path.join(tmp, 'sample-repo');
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(projDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(projDir, 'index.txt'), 'v1\n', 'utf8');

  // Seed a stale legacy server.lock pointing at a LIVE non-backend PID (simulating Windows PID reuse)
  fs.writeFileSync(path.join(dataDir, 'server.lock'), String(process.pid), 'utf8');

  const port = 4591 + Math.floor(Math.random() * 400);
  const { child: backend, baseUrl } = await startTestBackend(port, dataDir);
  const mcp = createMcpClient(baseUrl);

  const runCli = (args) =>
    execFileSync(process.execPath, [CLI, '--lang', 'en', ...args], {
      cwd: ROOT,
      env: {
        ...process.env,
        WEBCODEX_BACKEND_URL: baseUrl,
        WEBCODEX_DATA_DIR: dataDir,
        WEBCODEX_KEY_FILE: path.join(tmp, 'master.key'),
        NO_COLOR: '1',
      },
      encoding: 'utf8',
    });

  try {
    // 0. Stale lock was replaced with the live backend PID, and a real second instance is still rejected
    const lockObj = JSON.parse(fs.readFileSync(path.join(dataDir, 'server.lock'), 'utf8'));
    assert.equal(lockObj.pid, backend.pid);
    assert.equal(lockObj.port, port);

    const dup = await new Promise((resolve) => {
      const p = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], {
        cwd: ROOT,
        env: { ...process.env, PORT: String(port), WEBCODEX_DATA_DIR: dataDir },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stderr = '';
      p.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
      p.on('close', (code) => resolve({ code, stderr }));
    });
    assert.notEqual(dup.code, 0);
    assert.match(dup.stderr, /Backend already running/);

    // 1. CLI help (EN + ZH UTF-8 integrity) & add project (defaults to readonly)
    assert.match(runCli(['--help']), /Usage: web-codex/);
    const zhHelp = execFileSync(process.execPath, [CLI, '--lang', 'zh', '--help'], {
      cwd: ROOT,
      env: { ...process.env, NO_COLOR: '1' },
      encoding: 'utf8',
    });
    assert.match(zhHelp, /用法: web-codex/);
    assert.equal(zhHelp.includes('å'), false);
    const addOut = runCli(['projects', 'add', projDir, '--id', 'sample']);
    assert.match(addOut, /\[Read-Only\]/);
    assert.match(addOut, /sample/);

    // 2. MCP initialize & list 14 tools
    const init = await mcp.rpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'test-client', version: '1.0' },
    });
    assert.equal(init.result.serverInfo.name, 'web-codex');
    assert.equal((await mcp.rpc('tools/list', {})).result.tools.length, 14);

    // 3. Write rejected while readonly
    const blocked = await mcp.rpc('tools/call', {
      name: 'write_file',
      arguments: { project_id: 'sample', path: 'index.txt', content: 'v2\n' },
    });
    assert.equal(blocked.result.isError, true);
    assert.match(blocked.result.content[0].text, /Read-Only/i);

    // 4. Switch to readwrite via CLI, verify global write toggle, and write via MCP
    assert.match(runCli(['projects', 'mode', 'sample', 'readwrite']), /\[Read-Write\]/);
    assert.match(runCli(['write', 'off']), /OFF/);
    assert.match(runCli(['write', 'on']), /ON/);

    const okWrite = await mcp.rpc('tools/call', {
      name: 'write_file',
      arguments: { project_id: 'sample', path: 'index.txt', content: 'v2\n' },
    });
    assert.equal(okWrite.result.isError, false);
    assert.equal('_audit' in okWrite.result.structuredContent, false);
    assert.equal(fs.readFileSync(path.join(projDir, 'index.txt'), 'utf8'), 'v2\n');

    // 5. Activity list omits diff; detail API & CLI diff --latest return full diff
    const act = await (await fetch(`${baseUrl}/api/activity`)).json();
    assert.equal(act.items.some((i) => i.status === 'blocked'), true);
    const writeItem = act.items.find((i) => i.status === 'ok' && i.category === 'write');
    assert.ok(writeItem);
    assert.equal(writeItem.hasDiff, true);
    assert.equal('diff' in writeItem, false);
    assert.equal(writeItem.stats.added, 1);
    assert.equal(writeItem.stats.removed, 1);

    const detail = await (await fetch(`${baseUrl}/api/activity/${encodeURIComponent(writeItem.id)}`)).json();
    assert.match(detail.item.diff, /-v1/);
    assert.match(detail.item.diff, /\+v2/);

    assert.match(runCli(['status']), /Online/);
    assert.match(runCli(['activity', '--limit', '10']), /\+1 -1/);
    const cliDiff = runCli(['diff', '--latest']);
    assert.match(cliDiff, /-v1/);
    assert.match(cliDiff, /\+v2/);

    assert.match(runCli(['projects', 'remove', 'sample']), /Removed sample/);
  } finally {
    mcp.close();
    try { await fetch(`${baseUrl}/api/shutdown`, { method: 'POST' }); } catch {}
    backend.kill();
    await new Promise((r) => setTimeout(r, 150));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
