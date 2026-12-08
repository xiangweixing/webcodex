import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function startTestBackend(port, dataDir) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      WEBCODEX_DATA_DIR: dataDir,
    },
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

  function rpc(method, params) {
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
  }

  return {
    rpc,
    close: () => {
      try {
        child.kill();
      } catch {}
    },
  };
}

test('backend API + MCP stdio enforce default readonly and live mode switching', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webcodex-mcp-test-'));
  const projDir = path.join(tmp, 'sample-repo');
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(projDir, { recursive: true });
  fs.writeFileSync(path.join(projDir, 'index.txt'), 'v1\n', 'utf8');

  const port = 4591 + Math.floor(Math.random() * 400);
  const { child: backend, baseUrl } = await startTestBackend(port, dataDir);
  const mcp = createMcpClient(baseUrl);

  try {
    // 1. Add project without mode -> defaults to readonly
    const addRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'sample', name: 'Sample', directory: projDir }),
    });
    assert.equal(addRes.status, 201);
    const added = await addRes.json();
    assert.equal(added.project.mode, 'readonly');

    // 2. Initialize MCP & list 14 tools
    const init = await mcp.rpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'test-client', version: '1.0' },
    });
    assert.equal(init.result.serverInfo.name, 'web-codex');

    const tools = await mcp.rpc('tools/list', {});
    assert.equal(tools.result.tools.length, 14);

    // 3. Write rejected while readonly
    const blockedWrite = await mcp.rpc('tools/call', {
      name: 'write_file',
      arguments: { project_id: 'sample', path: 'index.txt', content: 'v2\n' },
    });
    assert.equal(blockedWrite.result.isError, true);
    assert.match(blockedWrite.result.content[0].text, /Read-Only/i);

    // 4. Switch to readwrite via API -> write succeeds immediately
    const putRes = await fetch(`${baseUrl}/api/projects/sample`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'readwrite' }),
    });
    assert.equal(putRes.status, 200);

    const okWrite = await mcp.rpc('tools/call', {
      name: 'write_file',
      arguments: { project_id: 'sample', path: 'index.txt', content: 'v2\n' },
    });
    assert.equal(okWrite.result.isError, false);
    assert.equal('_audit' in okWrite.result.structuredContent, false);
    assert.equal(fs.readFileSync(path.join(projDir, 'index.txt'), 'utf8'), 'v2\n');

    // 5. Activity log captured both blocked and ok calls; list omits diff, detail returns diff
    const actRes = await fetch(`${baseUrl}/api/activity`);
    const act = await actRes.json();
    assert.equal(act.items.length >= 2, true);
    assert.equal(act.items.some((i) => i.status === 'blocked'), true);
    const writeItem = act.items.find((i) => i.status === 'ok' && i.category === 'write');
    assert.ok(writeItem);
    assert.equal(writeItem.hasDiff, true);
    assert.equal('diff' in writeItem, false);
    assert.equal(writeItem.stats.added, 1);
    assert.equal(writeItem.stats.removed, 1);

    const detailRes = await fetch(`${baseUrl}/api/activity/${encodeURIComponent(writeItem.id)}`);
    assert.equal(detailRes.status, 200);
    const detailData = await detailRes.json();
    assert.match(detailData.item.diff, /-v1/);
    assert.match(detailData.item.diff, /\+v2/);
  } finally {
    mcp.close();
    try {
      await fetch(`${baseUrl}/api/shutdown`, { method: 'POST' });
    } catch {}
    backend.kill();
    await new Promise((r) => setTimeout(r, 150));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
