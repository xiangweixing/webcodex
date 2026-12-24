import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ProjectStore, validateProjectDirectory } from '../core/project-store.mjs';
import {
  PolicyError,
  getProjectOverview,
  listProjectFiles,
  readProjectFiles,
  searchProjectText,
  writeProjectFile,
  applyTextEdits,
  applyProjectPatch,
  moveOrCopyPath,
  deleteProjectPaths,
  gitStatus,
  gitDiff,
  runProjectCommand,
} from '../core/workspace-ops.mjs';
import { LinuxTunnelVault, redactSecret } from '../linux/vault.mjs';

test('workspace-ops enforces readonly/readwrite/super permissions, sha256 locks, patches, git, and path safety', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webcodex-core-'));
  const dirA = path.join(root, 'repo-ro');
  const dirB = path.join(root, 'repo-rw');
  const dirC = path.join(root, 'repo-super');
  fs.mkdirSync(dirA, { recursive: true });
  fs.mkdirSync(dirB, { recursive: true });
  fs.mkdirSync(dirC, { recursive: true });

  fs.writeFileSync(path.join(dirA, 'README.md'), '# Repo A\nhello readonly\n', 'utf8');
  fs.writeFileSync(path.join(dirB, 'app.js'), 'const msg = "hello";\nconsole.log(msg);\n', 'utf8');
  fs.writeFileSync(path.join(dirC, 'calc.mjs'), 'export const add = (a, b) => a + b;\n', 'utf8');

  // Single Git repo init for the whole core test suite
  execFileSync('git', ['init'], { cwd: dirB, windowsHide: true });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dirB, windowsHide: true });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dirB, windowsHide: true });
  execFileSync('git', ['add', '.'], { cwd: dirB, windowsHide: true });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dirB, windowsHide: true });

  const store = new ProjectStore(path.join(root, 'projects.json'));
  const addedA = store.addProject({ id: 'proj-a', name: 'Repo A', directory: dirA });
  const addedB = store.addProject({ id: 'proj-b', name: 'Repo B', directory: dirB, mode: 'readwrite' });
  const addedC = store.addProject({ id: 'proj-c', name: 'Repo C', directory: dirC, mode: 'super' });

  try {
    // 1. Default modes
    assert.equal(addedA.mode, 'readonly');
    assert.equal(addedB.mode, 'readwrite');
    assert.equal(addedC.mode, 'super');

    // 2. Readonly allows inspection, blocks writes & exec
    const { cfg, project: pA } = store.getProject('proj-a');
    const overview = await getProjectOverview(pA);
    assert.equal(overview.allow_write, false);
    assert.equal(listProjectFiles(pA).entries.some((e) => e.path === 'README.md'), true);
    assert.match(readProjectFiles(pA, [{ path: 'README.md' }]).files[0].content, /hello readonly/);
    assert.equal(searchProjectText(pA, { query: 'readonly' }).match_count, 1);

    assert.throws(
      () => writeProjectFile(cfg, pA, { path: 'hack.txt', content: 'nope' }),
      (err) => err instanceof PolicyError && err.code === 'READ_ONLY_DENIED',
    );
    assert.throws(
      () => applyTextEdits(cfg, pA, { path: 'README.md', edits: [{ old_text: 'readonly', new_text: 'rw' }] }),
      (err) => err instanceof PolicyError,
    );
    assert.throws(
      () => deleteProjectPaths(cfg, pA, { paths: ['README.md'] }),
      (err) => err instanceof PolicyError,
    );
    await assert.rejects(
      () => runProjectCommand(cfg, pA, { command: 'echo hi' }),
      (err) => err instanceof PolicyError,
    );
    assert.equal(fs.existsSync(path.join(dirA, 'hack.txt')), false);

    // 3. Readwrite supports sha256 guard, edit, append, patch, git, cross-project copy, delete; blocks exec
    const { project: pB } = store.getProject('proj-b');
    const initialHash = readProjectFiles(pB, [{ path: 'app.js' }]).files[0].sha256;
    assert.throws(
      () => applyTextEdits(cfg, pB, { path: 'app.js', expected_sha256: '0000', edits: [{ old_text: 'hello', new_text: 'x' }] }),
      /SHA-256 mismatch/,
    );

    const editRes = applyTextEdits(cfg, pB, {
      path: 'app.js',
      expected_sha256: initialHash,
      edits: [{ old_text: '"hello"', new_text: '"webcodex"' }],
    });
    assert.equal(editRes.edits_applied, 1);
    assert.equal(editRes._audit.stats.added, 1);
    assert.equal(editRes._audit.stats.removed, 1);
    assert.match(editRes._audit.diff, /\+const msg = "webcodex";/);

    // Append with expected_sha256 reuses single read
    const appendRes = writeProjectFile(cfg, pB, {
      path: 'app.js',
      mode: 'append',
      expected_sha256: editRes.sha256,
      content: '// tail\n',
    });
    assert.match(fs.readFileSync(path.join(dirB, 'app.js'), 'utf8'), /\/\/ tail\n$/);
    assert.ok(appendRes.sha256);

    const st = await gitStatus(pB);
    assert.equal(st.is_git, true);
    assert.equal(st.clean, false);
    assert.match((await gitDiff(pB, {})).diff, /\+const msg = "webcodex";/);

    const patchRes = applyProjectPatch(cfg, pB, {
      patch: '*** Begin Patch\n*** Add File: notes.txt\n+line 1\n+line 2\n*** End Patch',
    });
    assert.equal(patchRes.changed_count, 1);
    assert.equal(fs.readFileSync(path.join(dirB, 'notes.txt'), 'utf8'), 'line 1\nline 2');

    const cpRes = moveOrCopyPath(cfg, pA, pB, { operation: 'copy', source_path: 'README.md', target_path: 'copied.md' });
    assert.equal(cpRes.target_path, 'copied.md');
    assert.equal(fs.existsSync(path.join(dirB, 'copied.md')), true);

    // Same-path move with overwrite=true must NOT delete the source file
    moveOrCopyPath(cfg, pB, pB, { operation: 'move', source_path: 'copied.md', target_path: 'copied.md', overwrite: true });
    assert.equal(fs.existsSync(path.join(dirB, 'copied.md')), true);

    // '$' replacement patterns ($&, $$, $') in edits and unified diff patches (with timestamp header) must be preserved verbatim
    writeProjectFile(cfg, pB, { path: 'dollar.txt', content: 'token = PLACEHOLDER\n' });
    applyTextEdits(cfg, pB, { path: 'dollar.txt', edits: [{ old_text: 'PLACEHOLDER', new_text: '$& $$ $\'' }] });
    assert.equal(fs.readFileSync(path.join(dirB, 'dollar.txt'), 'utf8'), 'token = $& $$ $\'\n');
    applyProjectPatch(cfg, pB, {
      patch: [
        '--- a/dollar.txt\t2026-12-24 00:00:00 +0900',
        '+++ b/dollar.txt\t2026-12-24 00:00:01 +0900',
        '@@ -1,1 +1,1 @@',
        '-token = $& $$ $\'',
        '+token = $$ $& done',
      ].join('\n'),
    });
    assert.equal(fs.readFileSync(path.join(dirB, 'dollar.txt'), 'utf8'), 'token = $$ $& done\n');

    // Appending text to a binary file must be rejected
    fs.writeFileSync(path.join(dirB, 'bin.dat'), Buffer.from([0x00, 0x01, 0x02, 0x03]));
    assert.throws(
      () => writeProjectFile(cfg, pB, { path: 'bin.dat', mode: 'append', content: 'abc' }),
      /binary/i,
    );

    deleteProjectPaths(cfg, pB, { paths: ['notes.txt'] });
    assert.equal(fs.existsSync(path.join(dirB, 'notes.txt')), false);

    await assert.rejects(
      () => runProjectCommand(cfg, pB, { command: 'echo test' }),
      (err) => err instanceof PolicyError && err.code === 'EXEC_DENIED',
    );

    // 4. Super mode executes commands and blocks path escapes
    const { project: pC } = store.getProject('proj-c');
    const execRes = await runProjectCommand(cfg, pC, { command: 'node -e "console.log(2+3)"' });
    assert.equal(execRes.exit_code, 0);
    assert.match(execRes.stdout, /5/);

    const esc = readProjectFiles(pC, [{ path: '../repo-ro/README.md' }]);
    assert.equal(esc.files[0].ok, false);
    assert.match(esc.files[0].error, /escapes/i);

    assert.ok(validateProjectDirectory('C:\\'));
    assert.ok(validateProjectDirectory('\\\\server\\share'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('LinuxTunnelVault encrypts, detects tampering, clears state, and redacts secrets', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webcodex-vault-'));
  try {
    const vault = new LinuxTunnelVault(path.join(tmp, 'data'), path.join(tmp, 'master.key'));
    assert.equal(vault.hasSavedState(), false);

    vault.saveState({ tunnelId: 'tunnel_test_01', apiKey: 'sk-linux-secret-1234567890', autoConnect: true });
    assert.equal(vault.hasSavedState(), true);

    const raw = fs.readFileSync(vault.stateFile, 'utf8');
    assert.equal(raw.includes('tunnel_test_01'), false);
    assert.equal(raw.includes('sk-linux-secret'), false);

    const loaded = vault.loadState();
    assert.equal(loaded.tunnelId, 'tunnel_test_01');
    assert.equal(loaded.apiKey, 'sk-linux-secret-1234567890');
    assert.equal(loaded.autoConnect, true);

    const tampered = JSON.parse(raw);
    tampered.data = Buffer.from('corrupted').toString('base64');
    fs.writeFileSync(vault.stateFile, JSON.stringify(tampered), 'utf8');
    assert.throws(() => vault.loadState());

    assert.equal(vault.clearState(), true);
    assert.equal(vault.hasSavedState(), false);
    assert.equal(redactSecret('Bearer sk-1234567890abcdef', 'sk-1234567890abcdef').includes('sk-'), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
