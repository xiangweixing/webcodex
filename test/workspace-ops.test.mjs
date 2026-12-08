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

function makeTempEnv() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webcodex-ops-'));
  const dirA = path.join(root, 'repo-readonly');
  const dirB = path.join(root, 'repo-readwrite');
  const dirC = path.join(root, 'repo-super');
  fs.mkdirSync(dirA, { recursive: true });
  fs.mkdirSync(dirB, { recursive: true });
  fs.mkdirSync(dirC, { recursive: true });

  fs.writeFileSync(path.join(dirA, 'README.md'), '# Repo A\nhello readonly\n', 'utf8');
  fs.writeFileSync(path.join(dirB, 'app.js'), 'const msg = "hello";\nconsole.log(msg);\n', 'utf8');
  fs.writeFileSync(path.join(dirC, 'calc.mjs'), 'export const add = (a, b) => a + b;\n', 'utf8');

  // Init git in dirB
  execFileSync('git', ['init'], { cwd: dirB, windowsHide: true });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dirB, windowsHide: true });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dirB, windowsHide: true });
  execFileSync('git', ['add', '.'], { cwd: dirB, windowsHide: true });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dirB, windowsHide: true });

  const store = new ProjectStore(path.join(root, 'projects.json'));
  const pA = store.addProject({ id: 'proj-a', name: 'Repo A', directory: dirA }); // default readonly
  const pB = store.addProject({ id: 'proj-b', name: 'Repo B', directory: dirB, mode: 'readwrite' });
  const pC = store.addProject({ id: 'proj-c', name: 'Repo C', directory: dirC, mode: 'super' });

  return { root, dirA, dirB, dirC, store, pA, pB, pC };
}

test('new project defaults to readonly mode', () => {
  const env = makeTempEnv();
  try {
    assert.equal(env.pA.mode, 'readonly');
    assert.equal(env.pB.mode, 'readwrite');
    assert.equal(env.pC.mode, 'super');
  } finally {
    fs.rmSync(env.root, { recursive: true, force: true });
  }
});

test('readonly project allows inspection but blocks all writes and commands', async () => {
  const env = makeTempEnv();
  try {
    const { cfg, project } = env.store.getProject('proj-a');
    const overview = await getProjectOverview(project);
    assert.equal(overview.mode, 'readonly');
    assert.equal(overview.allow_write, false);

    const listed = listProjectFiles(project);
    assert.equal(listed.entries.some((e) => e.path === 'README.md'), true);

    const read = readProjectFiles(project, [{ path: 'README.md' }]);
    assert.equal(read.files[0].ok, true);
    assert.match(read.files[0].content, /hello readonly/);

    const searched = searchProjectText(project, { query: 'readonly' });
    assert.equal(searched.match_count, 1);

    assert.throws(
      () => writeProjectFile(cfg, project, { path: 'hack.txt', content: 'nope' }),
      (err) => err instanceof PolicyError && err.code === 'READ_ONLY_DENIED',
    );
    assert.throws(
      () => applyTextEdits(cfg, project, { path: 'README.md', edits: [{ old_text: 'readonly', new_text: 'rw' }] }),
      (err) => err instanceof PolicyError,
    );
    assert.throws(
      () => deleteProjectPaths(cfg, project, { paths: ['README.md'] }),
      (err) => err instanceof PolicyError,
    );
    await assert.rejects(
      () => runProjectCommand(cfg, project, { command: 'echo hi' }),
      (err) => err instanceof PolicyError,
    );
    assert.equal(fs.existsSync(path.join(env.dirA, 'hack.txt')), false);
  } finally {
    fs.rmSync(env.root, { recursive: true, force: true });
  }
});

test('readwrite project supports edit, sha256 guard, patch, git, cross-project copy, and blocks exec', async () => {
  const env = makeTempEnv();
  try {
    const { cfg, project: pB } = env.store.getProject('proj-b');
    const { project: pA } = env.store.getProject('proj-a');

    const initialRead = readProjectFiles(pB, [{ path: 'app.js' }]);
    const hash = initialRead.files[0].sha256;

    // Stale sha256 should fail
    assert.throws(
      () =>
        applyTextEdits(cfg, pB, {
          path: 'app.js',
          expected_sha256: '0000',
          edits: [{ old_text: 'hello', new_text: 'world' }],
        }),
      /SHA-256 mismatch/,
    );

    // Valid edit
    const editRes = applyTextEdits(cfg, pB, {
      path: 'app.js',
      expected_sha256: hash,
      edits: [{ old_text: '"hello"', new_text: '"webcodex"' }],
    });
    assert.equal(editRes.edits_applied, 1);
    assert.equal(editRes._audit.stats.added, 1);
    assert.equal(editRes._audit.stats.removed, 1);
    assert.match(editRes._audit.diff, /-const msg = "hello";/);
    assert.match(editRes._audit.diff, /\+const msg = "webcodex";/);

    // Git status & diff reflect the edit
    const st = await gitStatus(pB);
    assert.equal(st.is_git, true);
    assert.equal(st.clean, false);
    const diff = await gitDiff(pB, {});
    assert.match(diff.diff, /\+const msg = "webcodex";/);

    // Patch format *** Begin Patch
    const patchRes = applyProjectPatch(cfg, pB, {
      patch: [
        '*** Begin Patch',
        '*** Add File: notes.txt',
        '+line 1',
        '+line 2',
        '*** End Patch',
      ].join('\n'),
    });
    assert.equal(patchRes.changed_count, 1);
    assert.equal(fs.readFileSync(path.join(env.dirB, 'notes.txt'), 'utf8'), 'line 1\nline 2');

    // Cross-project copy from readonly A to readwrite B
    const cpRes = moveOrCopyPath(cfg, pA, pB, {
      operation: 'copy',
      source_path: 'README.md',
      target_path: 'copied-readme.md',
    });
    assert.equal(cpRes.target_path, 'copied-readme.md');
    assert.equal(fs.existsSync(path.join(env.dirB, 'copied-readme.md')), true);

    // Delete file
    deleteProjectPaths(cfg, pB, { paths: ['notes.txt'] });
    assert.equal(fs.existsSync(path.join(env.dirB, 'notes.txt')), false);

    // Exec must still be denied in readwrite
    await assert.rejects(
      () => runProjectCommand(cfg, pB, { command: 'echo test' }),
      (err) => err instanceof PolicyError && err.code === 'EXEC_DENIED',
    );
  } finally {
    fs.rmSync(env.root, { recursive: true, force: true });
  }
});

test('super mode allows command execution and rejects path escapes', async () => {
  const env = makeTempEnv();
  try {
    const { cfg, project: pC } = env.store.getProject('proj-c');
    const execRes = await runProjectCommand(cfg, pC, { command: 'node -e "console.log(2+3)"' });
    assert.equal(execRes.exit_code, 0);
    assert.match(execRes.stdout, /5/);

    const readRes = readProjectFiles(pC, [{ path: '../repo-readonly/README.md' }]);
    assert.equal(readRes.files[0].ok, false);
    assert.match(readRes.files[0].error, /escapes/i);

    assert.ok(validateProjectDirectory('C:\\'));
    assert.ok(validateProjectDirectory('\\\\server\\share'));
  } finally {
    fs.rmSync(env.root, { recursive: true, force: true });
  }
});
