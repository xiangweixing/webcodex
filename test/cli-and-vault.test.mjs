import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LinuxTunnelVault, redactSecret } from '../linux/vault.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'linux', 'cli', 'web-codex.mjs');

test('LinuxTunnelVault encrypts, decrypts, detects tampering, and redacts secrets', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webcodex-vault-'));
  const dataDir = path.join(tmp, 'data');
  const keyFile = path.join(tmp, 'master.key');
  try {
    const vault = new LinuxTunnelVault(dataDir, keyFile);
    assert.equal(vault.hasSavedState(), false);

    vault.saveState({
      tunnelId: 'tunnel_linux_test_01',
      apiKey: 'sk-linux-super-secret-1234567890',
      autoConnect: true,
    });
    assert.equal(vault.hasSavedState(), true);

    // Ensure ciphertext on disk contains no plaintext
    const rawOnDisk = fs.readFileSync(vault.stateFile, 'utf8');
    assert.equal(rawOnDisk.includes('tunnel_linux_test_01'), false);
    assert.equal(rawOnDisk.includes('sk-linux-super-secret'), false);

    // Round-trip decrypt
    const loaded = vault.loadState();
    assert.equal(loaded.tunnelId, 'tunnel_linux_test_01');
    assert.equal(loaded.apiKey, 'sk-linux-super-secret-1234567890');
    assert.equal(loaded.autoConnect, true);

    // Tampered ciphertext must throw auth error
    const tampered = JSON.parse(rawOnDisk);
    tampered.data = Buffer.from('corrupted-bytes').toString('base64');
    fs.writeFileSync(vault.stateFile, JSON.stringify(tampered), 'utf8');
    assert.throws(() => vault.loadState());

    // Clear removes state
    assert.equal(vault.clearState(), true);
    assert.equal(vault.hasSavedState(), false);

    // Secret redaction
    assert.equal(
      redactSecret('Authorization: Bearer sk-1234567890abcdef', 'sk-1234567890abcdef').includes('sk-'),
      false,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Linux CLI manages projects, modes, global write switch, activity, and colored diffs', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webcodex-cli-'));
  const dataDir = path.join(tmp, 'data');
  const repoDir = path.join(tmp, 'demo-repo');
  fs.mkdirSync(repoDir, { recursive: true });
  fs.writeFileSync(path.join(repoDir, 'hello.txt'), 'line-old\n', 'utf8');

  const port = 4650 + Math.floor(Math.random() * 300);
  const backendUrl = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), WEBCODEX_DATA_DIR: dataDir },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const runCli = (args) =>
    execFileSync(process.execPath, [CLI, '--lang', 'en', ...args], {
      cwd: ROOT,
      env: {
        ...process.env,
        WEBCODEX_BACKEND_URL: backendUrl,
        WEBCODEX_DATA_DIR: dataDir,
        WEBCODEX_KEY_FILE: path.join(tmp, 'master.key'),
        NO_COLOR: '1',
      },
      encoding: 'utf8',
    });

  try {
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`${backendUrl}/api/health`);
        if (r.ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }

    // Verify CLI help uses web-codex
    const helpOut = runCli(['--help']);
    assert.match(helpOut, /Usage: web-codex/);

    // Add project (defaults to readonly)
    const addOut = runCli(['projects', 'add', repoDir, '--id', 'demo']);
    assert.match(addOut, /\[Read-Only\]/);
    assert.match(addOut, /demo/);

    // Switch mode to readwrite
    const modeOut = runCli(['projects', 'mode', 'demo', 'readwrite']);
    assert.match(modeOut, /\[Read-Write\]/);

    // Toggle global write off then on
    assert.match(runCli(['write', 'off']), /OFF/);
    assert.match(runCli(['write', 'on']), /ON/);

    // Trigger an MCP write via backend API to create an activity diff
    const writeRes = await fetch(`${backendUrl}/api/mcp/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tool: 'write_file',
        arguments: { project_id: 'demo', path: 'hello.txt', content: 'line-new\n' },
      }),
    });
    assert.equal(writeRes.status, 200);

    // Status & activity & diff --latest
    const statusOut = runCli(['status']);
    assert.match(statusOut, /Online/);
    assert.match(statusOut, /demo/);

    const actOut = runCli(['activity', '--limit', '10']);
    assert.match(actOut, /write_file/);
    assert.match(actOut, /\+1 -1/);

    const diffOut = runCli(['diff', '--latest']);
    assert.match(diffOut, /-line-old/);
    assert.match(diffOut, /\+line-new/);

    // Remove project
    assert.match(runCli(['projects', 'remove', 'demo']), /Removed demo/);
  } finally {
    try {
      await fetch(`${backendUrl}/api/shutdown`, { method: 'POST' });
    } catch {}
    server.kill();
    await new Promise((r) => setTimeout(r, 150));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
