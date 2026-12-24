import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { resolveSafeProjectPath, canonicalDir, isPathInside, isSamePath, atomicWriteFile } from './project-store.mjs';

const execFileAsync = promisify(execFile);

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'target',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '__pycache__',
  '.venv',
  'venv',
  '.idea',
  '.vs',
]);

const MANIFEST_FILES = [
  'package.json',
  'Cargo.toml',
  'pyproject.toml',
  'go.mod',
  'pom.xml',
  'build.gradle',
  'README.md',
  'README.zh-CN.md',
  'AGENTS.md',
];

export class PolicyError extends Error {
  constructor(message, code = 'POLICY_DENIED') {
    super(message);
    this.name = 'PolicyError';
    this.code = code;
  }
}

export function assertCanWrite(cfg, project) {
  if (!cfg.globalWriteEnabled) {
    throw new PolicyError(
      'Global write switch is disabled in web-codex. Enable it to allow modifications.',
      'READ_ONLY_DENIED',
    );
  }
  if (project.mode === 'readonly') {
    throw new PolicyError(
      `Project '${project.id}' is in Read-Only mode. Switch it to Read-Write or Super Mode in web-codex to modify files.`,
      'READ_ONLY_DENIED',
    );
  }
}

export function assertCanExec(cfg, project) {
  assertCanWrite(cfg, project);
  if (project.mode !== 'super') {
    throw new PolicyError(
      `Project '${project.id}' is in '${project.mode}' mode. Command execution requires Super Mode.`,
      'EXEC_DENIED',
    );
  }
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function looksBinary(buf) {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0) return true;
  }
  return false;
}

function splitNormLines(text) {
  if (text === null || text === undefined || text === '') return [];
  const norm = text.replace(/\r\n/g, '\n');
  const lines = norm.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function truncateDiff(diffText, maxChars = 32000) {
  return diffText.length > maxChars ? `${diffText.slice(0, maxChars)}\n... (diff truncated)` : diffText;
}

export function buildUnifiedDiff(relPath, beforeText, afterText, contextLines = 3) {
  const isNew = beforeText === null || beforeText === undefined;
  const isDel = afterText === null || afterText === undefined;
  const oldLines = splitNormLines(beforeText);
  const newLines = splitNormLines(afterText);

  if (!isNew && !isDel && oldLines.length === newLines.length && oldLines.every((l, idx) => l === newLines[idx])) {
    return { diff: '', added: 0, removed: 0 };
  }

  const headerOld = isNew ? '--- /dev/null' : `--- a/${relPath}`;
  const headerNew = isDel ? '+++ /dev/null' : `+++ b/${relPath}`;

  // Trim common prefix and suffix to keep DP matrix tiny
  let prefix = 0;
  const minLen = Math.min(oldLines.length, newLines.length);
  while (prefix < minLen && oldLines[prefix] === newLines[prefix]) prefix++;

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const midOld = oldLines.slice(prefix, oldLines.length - suffix);
  const midNew = newLines.slice(prefix, newLines.length - suffix);

  let ops = [];
  if (midOld.length === 0 && midNew.length === 0) {
    return { diff: '', added: 0, removed: 0 };
  } else if (midOld.length * midNew.length <= 1500000) {
    const m = midOld.length;
    const n = midNew.length;
    const dp = new Int32Array((m + 1) * (n + 1));
    for (let i = m - 1; i >= 0; i--) {
      const rowOff = i * (n + 1);
      const nextOff = (i + 1) * (n + 1);
      for (let j = n - 1; j >= 0; j--) {
        if (midOld[i] === midNew[j]) {
          dp[rowOff + j] = 1 + dp[nextOff + j + 1];
        } else {
          const a = dp[nextOff + j];
          const b = dp[rowOff + j + 1];
          dp[rowOff + j] = a >= b ? a : b;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midOld[i] === midNew[j]) {
        ops.push({ type: ' ', line: midOld[i], oldIdx: prefix + i, newIdx: prefix + j });
        i++;
        j++;
      } else if (dp[(i + 1) * (n + 1) + j] >= dp[i * (n + 1) + j + 1]) {
        ops.push({ type: '-', line: midOld[i], oldIdx: prefix + i, newIdx: prefix + j });
        i++;
      } else {
        ops.push({ type: '+', line: midNew[j], oldIdx: prefix + i, newIdx: prefix + j });
        j++;
      }
    }
    while (i < m) {
      ops.push({ type: '-', line: midOld[i], oldIdx: prefix + i, newIdx: prefix + j });
      i++;
    }
    while (j < n) {
      ops.push({ type: '+', line: midNew[j], oldIdx: prefix + i, newIdx: prefix + j });
      j++;
    }
  } else {
    for (let i = 0; i < midOld.length; i++) {
      ops.push({ type: '-', line: midOld[i], oldIdx: prefix + i, newIdx: prefix });
    }
    for (let j = 0; j < midNew.length; j++) {
      ops.push({ type: '+', line: midNew[j], oldIdx: prefix + midOld.length, newIdx: prefix + j });
    }
  }

  // Reconstruct full line-op list for context grouping
  const fullOps = [];
  for (let k = 0; k < prefix; k++) {
    fullOps.push({ type: ' ', line: oldLines[k], oldIdx: k, newIdx: k });
  }
  for (const op of ops) fullOps.push(op);
  for (let k = 0; k < suffix; k++) {
    const oi = oldLines.length - suffix + k;
    const ni = newLines.length - suffix + k;
    fullOps.push({ type: ' ', line: oldLines[oi], oldIdx: oi, newIdx: ni });
  }

  let added = 0;
  let removed = 0;
  const changeIndices = [];
  for (let k = 0; k < fullOps.length; k++) {
    if (fullOps[k].type === '+') {
      added++;
      changeIndices.push(k);
    } else if (fullOps[k].type === '-') {
      removed++;
      changeIndices.push(k);
    }
  }
  if (changeIndices.length === 0) return { diff: '', added: 0, removed: 0 };

  const hunks = [];
  let hStart = Math.max(0, changeIndices[0] - contextLines);
  let hEnd = Math.min(fullOps.length - 1, changeIndices[0] + contextLines);
  for (let idx = 1; idx < changeIndices.length; idx++) {
    const nextStart = Math.max(0, changeIndices[idx] - contextLines);
    const nextEnd = Math.min(fullOps.length - 1, changeIndices[idx] + contextLines);
    if (nextStart <= hEnd + 1) {
      hEnd = nextEnd;
    } else {
      hunks.push([hStart, hEnd]);
      hStart = nextStart;
      hEnd = nextEnd;
    }
  }
  hunks.push([hStart, hEnd]);

  const out = [headerOld, headerNew];
  for (const [s, e] of hunks) {
    let oldCount = 0;
    let newCount = 0;
    let oldStart = null;
    let newStart = null;
    const body = [];
    for (let k = s; k <= e; k++) {
      const op = fullOps[k];
      if (oldStart === null) oldStart = op.oldIdx + 1;
      if (newStart === null) newStart = op.newIdx + 1;
      if (op.type === ' ') {
        oldCount++;
        newCount++;
      } else if (op.type === '-') {
        oldCount++;
      } else if (op.type === '+') {
        newCount++;
      }
      body.push(`${op.type}${op.line}`);
    }
    const os = isNew ? 0 : (oldStart ?? 1);
    const ns = isDel ? 0 : (newStart ?? 1);
    out.push(`@@ -${os},${oldCount} +${ns},${newCount} @@`);
    out.push(...body);
    if (out.length > 600) {
      out.push('... (diff truncated)');
      break;
    }
  }

  const diffText = truncateDiff(out.join('\n'));
  return { diff: diffText, added, removed };
}

function globToRegex(glob) {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '<<GLOBSTAR>>')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/<<GLOBSTAR>>/g, '.*');
  return new RegExp(`^${escaped}$`, process.platform === 'win32' ? 'i' : '');
}

async function runGit(cwd, args, timeoutMs = 10000) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    });
    return { ok: true, stdout: stdout || '', stderr: stderr || '' };
  } catch (e) {
    return {
      ok: false,
      stdout: e.stdout ? String(e.stdout) : '',
      stderr: e.stderr ? String(e.stderr) : e.message,
      code: e.code,
    };
  }
}

export async function getGitSummary(directory) {
  const res = await runGit(directory, ['rev-parse', '--abbrev-ref', 'HEAD'], 4000);
  if (!res.ok) return { isGit: false, branch: null };
  return { isGit: true, branch: res.stdout.trim() || 'HEAD' };
}

export async function getProjectOverview(project) {
  const rootReal = canonicalDir(project.directory);
  const topEntries = fs.readdirSync(rootReal, { withFileTypes: true })
    .filter((d) => !d.name.startsWith('.') || d.name === '.github')
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
    .slice(0, 80)
    .map((d) => ({
      name: d.name,
      type: d.isDirectory() ? 'dir' : 'file',
    }));

  const manifests = MANIFEST_FILES.filter((m) => fs.existsSync(path.join(rootReal, m)));
  const git = await getGitSummary(rootReal);
  let dirtyCount = 0;
  if (git.isGit) {
    const st = await runGit(rootReal, ['status', '--porcelain'], 5000);
    if (st.ok) {
      dirtyCount = st.stdout.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
    }
  }
  return {
    project_id: project.id,
    name: project.name,
    mode: project.mode,
    allow_write: project.mode !== 'readonly',
    allow_exec: project.mode === 'super',
    top_entries: topEntries,
    manifests,
    git: { ...git, dirty_files: dirtyCount },
  };
}

export function listProjectFiles(project, opts = {}) {
  const subPath = opts.path || '';
  const maxDepth = Number.isInteger(opts.max_depth) ? Math.min(Math.max(opts.max_depth, 1), 10) : 4;
  const limit = Number.isInteger(opts.limit) ? Math.min(Math.max(opts.limit, 1), 500) : 200;
  const includeHidden = opts.include_hidden === true;
  const globRegex = opts.glob ? globToRegex(opts.glob.replace(/\\/g, '/')) : null;

  const { rootReal, targetReal } = resolveSafeProjectPath(project, subPath);
  if (!fs.statSync(targetReal).isDirectory()) {
    throw new Error(`Target '${subPath}' is not a directory.`);
  }

  const results = [];
  let truncated = false;

  function walk(dir, depth) {
    if (results.length >= limit) {
      truncated = true;
      return;
    }
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (results.length >= limit) {
        truncated = true;
        return;
      }
      if (!includeHidden && entry.name.startsWith('.')) continue;
      if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;

      const full = path.join(dir, entry.name);
      let real;
      try {
        real = fs.realpathSync.native(full);
      } catch {
        continue;
      }
      if (!isPathInside(rootReal, real)) continue;

      const rel = path.relative(rootReal, real).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (!globRegex || globRegex.test(rel)) {
          results.push({ path: rel, type: 'dir' });
        }
        if (depth < maxDepth) {
          walk(real, depth + 1);
        }
      } else if (entry.isFile()) {
        if (!globRegex || globRegex.test(rel) || globRegex.test(entry.name)) {
          const stat = fs.statSync(real);
          results.push({ path: rel, type: 'file', size: stat.size });
        }
      }
    }
  }

  walk(targetReal, 1);
  return { project_id: project.id, base: subPath || '.', count: results.length, truncated, entries: results };
}

export function readProjectFiles(project, items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 10) {
    throw new Error('files must be an array of 1 to 10 file requests.');
  }

  const results = [];
  for (const item of items) {
    const reqPath = typeof item === 'string' ? item : item?.path;
    try {
      const { targetReal, relativePath } = resolveSafeProjectPath(project, reqPath);
      const stat = fs.statSync(targetReal);
      if (!stat.isFile()) {
        results.push({ path: relativePath || reqPath, ok: false, error: 'Target is not a file.' });
        continue;
      }
      if (stat.size > 2 * 1024 * 1024) {
        results.push({
          path: relativePath,
          ok: false,
          size: stat.size,
          error: 'File exceeds 2 MB read limit. Use search_text or read specific smaller files.',
        });
        continue;
      }
      const buf = fs.readFileSync(targetReal);
      const sha256 = sha256Buffer(buf);
      if (looksBinary(buf)) {
        results.push({
          path: relativePath,
          ok: true,
          binary: true,
          size: stat.size,
          sha256,
          notice: 'Binary file detected; text content omitted.',
        });
        continue;
      }
      const text = buf.toString('utf8');
      const lines = text.split(/\r?\n/);
      const totalLines = lines.length;
      const startLine = Number.isInteger(item?.start_line) && item.start_line >= 1 ? item.start_line : 1;
      const maxSpan = 400;
      const requestedEnd = Number.isInteger(item?.end_line) && item.end_line >= startLine
        ? item.end_line
        : startLine + maxSpan - 1;
      const endLine = Math.min(totalLines, requestedEnd, startLine + maxSpan - 1);
      const slice = lines.slice(startLine - 1, endLine).join('\n');

      results.push({
        path: relativePath,
        ok: true,
        binary: false,
        size: stat.size,
        sha256,
        total_lines: totalLines,
        start_line: startLine,
        end_line: endLine,
        truncated: endLine < totalLines,
        content: slice,
      });
    } catch (e) {
      results.push({ path: String(reqPath || ''), ok: false, error: e.message });
    }
  }
  return { project_id: project.id, files: results };
}

export function searchProjectText(project, opts) {
  const query = opts.query;
  if (typeof query !== 'string' || !query.length) {
    throw new Error('query is required.');
  }
  const isRegex = opts.is_regex === true;
  const caseSensitive = opts.case_sensitive === true;
  const maxMatches = Number.isInteger(opts.max_matches) ? Math.min(Math.max(opts.max_matches, 1), 200) : 60;
  const subPath = opts.path || '';
  const globRegex = opts.file_glob ? globToRegex(opts.file_glob.replace(/\\/g, '/')) : null;

  let matcher;
  if (isRegex) {
    matcher = new RegExp(query, caseSensitive ? 'g' : 'gi');
  } else {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    matcher = new RegExp(escaped, caseSensitive ? 'g' : 'gi');
  }

  const { rootReal, targetReal } = resolveSafeProjectPath(project, subPath);
  const matches = [];
  let filesScanned = 0;
  let truncated = false;

  function scanFile(fileReal, rel) {
    if (matches.length >= maxMatches) {
      truncated = true;
      return;
    }
    const stat = fs.statSync(fileReal);
    if (stat.size > 1024 * 1024) return;
    const buf = fs.readFileSync(fileReal);
    if (looksBinary(buf)) return;
    filesScanned++;
    const lines = buf.toString('utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      matcher.lastIndex = 0;
      if (matcher.test(lines[i])) {
        matches.push({
          path: rel,
          line: i + 1,
          text: lines[i].slice(0, 400),
        });
        if (matches.length >= maxMatches) {
          truncated = true;
          return;
        }
      }
    }
  }

  function walk(dir) {
    if (matches.length >= maxMatches) return;
    const stat = fs.statSync(dir);
    if (stat.isFile()) {
      const rel = path.relative(rootReal, dir).replace(/\\/g, '/');
      if (!globRegex || globRegex.test(rel) || globRegex.test(path.basename(rel))) {
        scanFile(dir, rel);
      }
      return;
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (matches.length >= maxMatches) {
        truncated = true;
        return;
      }
      if (entry.name.startsWith('.') && entry.name !== '.github') continue;
      if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      let real;
      try {
        real = fs.realpathSync.native(full);
      } catch {
        continue;
      }
      if (!isPathInside(rootReal, real)) continue;
      if (entry.isDirectory()) {
        walk(real);
      } else if (entry.isFile()) {
        const rel = path.relative(rootReal, real).replace(/\\/g, '/');
        if (!globRegex || globRegex.test(rel) || globRegex.test(entry.name)) {
          scanFile(real, rel);
        }
      }
    }
  }

  walk(targetReal);
  return {
    project_id: project.id,
    query,
    files_scanned: filesScanned,
    match_count: matches.length,
    truncated,
    matches,
  };
}

export function writeProjectFile(cfg, project, opts) {
  assertCanWrite(cfg, project);
  const mode = opts.mode || 'overwrite';
  if (!['create', 'overwrite', 'append'].includes(mode)) {
    throw new Error('mode must be create, overwrite, or append.');
  }
  if (typeof opts.content !== 'string') {
    throw new Error('content must be a string.');
  }

  const { targetReal, relativePath } = resolveSafeProjectPath(project, opts.path, { allowMissingTarget: true });
  if (!relativePath || relativePath === '.git' || relativePath.startsWith('.git/')) {
    throw new Error('Cannot write directly inside .git or the project root.');
  }
  const exists = fs.existsSync(targetReal);
  if (mode === 'create' && exists) {
    throw new Error(`File already exists: ${relativePath} (mode=create prevents overwriting).`);
  }
  let prevBuf = null;
  if (exists) {
    if (fs.statSync(targetReal).isDirectory()) {
      throw new Error(`Target is a directory: ${relativePath}`);
    }
    prevBuf = fs.readFileSync(targetReal);
  }
  if (opts.expected_sha256) {
    if (!exists) {
      throw new Error(`expected_sha256 provided, but file does not exist: ${relativePath}`);
    }
    if (sha256Buffer(prevBuf) !== opts.expected_sha256) {
      throw new Error(`SHA-256 mismatch for ${relativePath}. Re-read the file before writing.`);
    }
  }

  if (mode === 'append' && prevBuf && looksBinary(prevBuf)) {
    throw new Error(`Cannot append text to binary file: ${relativePath}`);
  }
  const beforeText = prevBuf && !looksBinary(prevBuf) ? prevBuf.toString('utf8') : null;
  const nextText = mode === 'append' && prevBuf ? prevBuf.toString('utf8') + opts.content : opts.content;
  const nextBuf = Buffer.from(nextText, 'utf8');
  atomicWriteFile(targetReal, nextBuf);
  const diffInfo = buildUnifiedDiff(relativePath, beforeText, nextText);
  return {
    project_id: project.id,
    path: relativePath,
    mode,
    bytes: nextBuf.length,
    sha256: sha256Buffer(nextBuf),
    _audit: {
      diff: diffInfo.diff,
      stats: { added: diffInfo.added, removed: diffInfo.removed, files: 1 },
    },
  };
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let idx = 0;
  while ((idx = haystack.indexOf(needle, idx)) !== -1) {
    count++;
    idx += needle.length;
  }
  return count;
}

export function applyTextEdits(cfg, project, opts) {
  assertCanWrite(cfg, project);
  if (!Array.isArray(opts.edits) || opts.edits.length === 0) {
    throw new Error('edits must be a non-empty array.');
  }
  const { targetReal, relativePath } = resolveSafeProjectPath(project, opts.path);
  if (!fs.statSync(targetReal).isFile()) {
    throw new Error(`Target is not a file: ${relativePath}`);
  }
  const rawBuf = fs.readFileSync(targetReal);
  if (looksBinary(rawBuf)) {
    throw new Error(`Cannot apply text edits to binary file: ${relativePath}`);
  }
  const currentHash = sha256Buffer(rawBuf);
  if (opts.expected_sha256 && currentHash !== opts.expected_sha256) {
    throw new Error(`SHA-256 mismatch for ${relativePath}. Re-read the file before editing.`);
  }

  const originalText = rawBuf.toString('utf8');
  const useCrlf = originalText.includes('\r\n');
  let working = useCrlf ? originalText.replace(/\r\n/g, '\n') : originalText;

  const applied = [];
  for (let i = 0; i < opts.edits.length; i++) {
    const edit = opts.edits[i];
    if (typeof edit?.old_text !== 'string' || edit.old_text.length === 0) {
      throw new Error(`Edit #${i + 1}: old_text must be a non-empty string.`);
    }
    if (typeof edit?.new_text !== 'string') {
      throw new Error(`Edit #${i + 1}: new_text must be a string.`);
    }
    const oldNorm = edit.old_text.replace(/\r\n/g, '\n');
    const newNorm = edit.new_text.replace(/\r\n/g, '\n');
    const count = countOccurrences(working, oldNorm);
    if (count === 0) {
      throw new Error(`Edit #${i + 1}: old_text not found in ${relativePath}.`);
    }
    if (count > 1 && edit.replace_all !== true) {
      throw new Error(
        `Edit #${i + 1}: old_text matched ${count} times in ${relativePath}. Provide more context or set replace_all=true.`,
      );
    }
    working = edit.replace_all === true ? working.split(oldNorm).join(newNorm) : working.replace(oldNorm, () => newNorm);
    applied.push({ index: i, replacements: edit.replace_all === true ? count : 1 });
  }

  const finalText = useCrlf ? working.replace(/\n/g, '\r\n') : working;
  const finalBuf = Buffer.from(finalText, 'utf8');
  atomicWriteFile(targetReal, finalBuf);
  const diffInfo = buildUnifiedDiff(relativePath, originalText, finalText);

  return {
    project_id: project.id,
    path: relativePath,
    edits_applied: applied.length,
    previous_sha256: currentHash,
    sha256: sha256Buffer(finalBuf),
    _audit: {
      diff: diffInfo.diff,
      stats: { added: diffInfo.added, removed: diffInfo.removed, files: 1 },
    },
  };
}

function parseCodexPatch(patchText) {
  const lines = patchText.replace(/\r\n/g, '\n').split('\n');
  let idx = lines.findIndex((l) => l.trim() === '*** Begin Patch');
  if (idx < 0) return null;
  idx++;
  const ops = [];
  while (idx < lines.length) {
    const line = lines[idx];
    if (line.trim() === '*** End Patch') break;
    if (line.startsWith('*** Add File: ')) {
      const filePath = line.slice('*** Add File: '.length).trim();
      idx++;
      const addedLines = [];
      while (idx < lines.length && !lines[idx].startsWith('*** ')) {
        addedLines.push(lines[idx].startsWith('+') ? lines[idx].slice(1) : lines[idx]);
        idx++;
      }
      ops.push({ type: 'add', path: filePath, content: addedLines.join('\n') });
    } else if (line.startsWith('*** Delete File: ')) {
      const filePath = line.slice('*** Delete File: '.length).trim();
      idx++;
      ops.push({ type: 'delete', path: filePath });
    } else if (line.startsWith('*** Update File: ')) {
      const filePath = line.slice('*** Update File: '.length).trim();
      idx++;
      const hunks = [];
      let currentHunk = null;
      while (idx < lines.length && !lines[idx].startsWith('*** ')) {
        const l = lines[idx];
        if (l.startsWith('@@')) {
          if (currentHunk) hunks.push(currentHunk);
          currentHunk = { lines: [] };
        } else if (currentHunk) {
          currentHunk.lines.push(l);
        } else if (l.startsWith(' ') || l.startsWith('+') || l.startsWith('-')) {
          currentHunk = { lines: [l] };
        }
        idx++;
      }
      if (currentHunk) hunks.push(currentHunk);
      ops.push({ type: 'update', path: filePath, hunks });
    } else {
      idx++;
    }
  }
  return ops;
}

function parseUnifiedDiff(patchText) {
  const lines = patchText.replace(/\r\n/g, '\n').split('\n');
  const ops = [];
  let i = 0;
  while (i < lines.length) {
    if (lines[i].startsWith('--- ') && i + 1 < lines.length && lines[i + 1].startsWith('+++ ')) {
      const oldHeader = lines[i].slice(4).split('\t')[0].trim().replace(/^a\//, '');
      const newHeader = lines[i + 1].slice(4).split('\t')[0].trim().replace(/^b\//, '');
      i += 2;
      const hunks = [];
      while (i < lines.length && !lines[i].startsWith('--- ') && !lines[i].startsWith('diff --git ')) {
        if (lines[i].startsWith('@@')) {
          i++;
          const hunkLines = [];
          while (
            i < lines.length &&
            !lines[i].startsWith('@@') &&
            !lines[i].startsWith('--- ') &&
            !lines[i].startsWith('diff --git ')
          ) {
            if (lines[i].startsWith('\\ No newline')) {
              i++;
              continue;
            }
            hunkLines.push(lines[i]);
            i++;
          }
          hunks.push({ lines: hunkLines });
        } else {
          i++;
        }
      }
      if (newHeader === '/dev/null') {
        ops.push({ type: 'delete', path: oldHeader });
      } else if (oldHeader === '/dev/null') {
        const content = hunks.flatMap((h) => h.lines.map((l) => (l.startsWith('+') ? l.slice(1) : l))).join('\n');
        ops.push({ type: 'add', path: newHeader, content });
      } else {
        ops.push({ type: 'update', path: newHeader, hunks });
      }
    } else {
      i++;
    }
  }
  return ops;
}

function applyHunksToText(originalText, hunks, filePath) {
  const useCrlf = originalText.includes('\r\n');
  let working = useCrlf ? originalText.replace(/\r\n/g, '\n') : originalText;
  for (let h = 0; h < hunks.length; h++) {
    const oldLines = [];
    const newLines = [];
    for (const line of hunks[h].lines) {
      if (line.startsWith('-')) {
        oldLines.push(line.slice(1));
      } else if (line.startsWith('+')) {
        newLines.push(line.slice(1));
      } else if (line.startsWith(' ')) {
        oldLines.push(line.slice(1));
        newLines.push(line.slice(1));
      } else {
        oldLines.push(line);
        newLines.push(line);
      }
    }
    const oldBlock = oldLines.join('\n');
    const newBlock = newLines.join('\n');
    const count = countOccurrences(working, oldBlock);
    if (count === 0) {
      throw new Error(`Patch hunk #${h + 1} context not found in ${filePath}.`);
    }
    if (count > 1) {
      throw new Error(`Patch hunk #${h + 1} matched ${count} places in ${filePath}; provide more surrounding context.`);
    }
    working = working.replace(oldBlock, () => newBlock);
  }
  return useCrlf ? working.replace(/\n/g, '\r\n') : working;
}

export function applyProjectPatch(cfg, project, opts) {
  assertCanWrite(cfg, project);
  if (typeof opts.patch !== 'string' || !opts.patch.trim()) {
    throw new Error('patch text is required.');
  }
  const ops = opts.patch.includes('*** Begin Patch') ? parseCodexPatch(opts.patch) : parseUnifiedDiff(opts.patch);
  if (!ops || ops.length === 0) {
    throw new Error('No valid patch operations found. Provide Unified Diff or *** Begin Patch format.');
  }

  // Stage and verify all operations before touching disk
  const staged = [];
  for (const op of ops) {
    if (!op.path || op.path === '.git' || op.path.startsWith('.git/')) {
      throw new Error(`Refusing to patch protected path: ${op.path}`);
    }
    if (op.type === 'add') {
      const { targetReal, relativePath } = resolveSafeProjectPath(project, op.path, { allowMissingTarget: true });
      if (fs.existsSync(targetReal)) {
        throw new Error(`Cannot add file that already exists: ${relativePath}`);
      }
      staged.push({ type: 'write', targetReal, relativePath, beforeText: null, afterText: op.content, buf: Buffer.from(op.content, 'utf8') });
    } else if (op.type === 'delete') {
      const { targetReal, relativePath } = resolveSafeProjectPath(project, op.path);
      if (!fs.statSync(targetReal).isFile()) {
        throw new Error(`Cannot delete non-file via patch: ${relativePath}`);
      }
      const prevBuf = fs.readFileSync(targetReal);
      staged.push({ type: 'delete', targetReal, relativePath, beforeText: looksBinary(prevBuf) ? null : prevBuf.toString('utf8') });
    } else if (op.type === 'update') {
      const { targetReal, relativePath } = resolveSafeProjectPath(project, op.path);
      if (!fs.statSync(targetReal).isFile()) {
        throw new Error(`Target is not a file: ${relativePath}`);
      }
      const original = fs.readFileSync(targetReal, 'utf8');
      const updated = applyHunksToText(original, op.hunks, relativePath);
      staged.push({ type: 'write', targetReal, relativePath, beforeText: original, afterText: updated, buf: Buffer.from(updated, 'utf8') });
    }
  }

  const changed = [];
  const diffChunks = [];
  let totalAdded = 0;
  let totalRemoved = 0;
  for (const item of staged) {
    if (item.type === 'delete') {
      fs.unlinkSync(item.targetReal);
      changed.push({ path: item.relativePath, action: 'deleted' });
      if (item.beforeText !== null) {
        const d = buildUnifiedDiff(item.relativePath, item.beforeText, null);
        if (d.diff) diffChunks.push(d.diff);
        totalAdded += d.added;
        totalRemoved += d.removed;
      }
    } else {
      atomicWriteFile(item.targetReal, item.buf);
      changed.push({ path: item.relativePath, action: 'written', sha256: sha256Buffer(item.buf) });
      const d = buildUnifiedDiff(item.relativePath, item.beforeText, item.afterText);
      if (d.diff) diffChunks.push(d.diff);
      totalAdded += d.added;
      totalRemoved += d.removed;
    }
  }

  const combinedDiff = truncateDiff(diffChunks.join('\n\n'));
  return {
    project_id: project.id,
    changed_count: changed.length,
    changes: changed,
    _audit: {
      diff: combinedDiff,
      stats: { added: totalAdded, removed: totalRemoved, files: changed.length },
    },
  };
}

export function moveOrCopyPath(cfg, sourceProject, targetProject, opts) {
  const op = opts.operation || 'move';
  if (!['move', 'copy'].includes(op)) {
    throw new Error('operation must be move or copy.');
  }
  // Destination always requires write permission
  assertCanWrite(cfg, targetProject);
  // Move also modifies source project
  if (op === 'move') {
    assertCanWrite(cfg, sourceProject);
  }

  const src = resolveSafeProjectPath(sourceProject, opts.source_path);
  const dst = resolveSafeProjectPath(targetProject, opts.target_path, { allowMissingTarget: true });
  if (!src.relativePath || !dst.relativePath) {
    throw new Error('Cannot move or copy the project root directory.');
  }
  if (dst.relativePath === '.git' || dst.relativePath.startsWith('.git/')) {
    throw new Error('Cannot write into .git directory.');
  }
  if (isSamePath(src.targetReal, dst.targetReal)) {
    return {
      operation: op,
      source_project_id: sourceProject.id,
      source_path: src.relativePath,
      target_project_id: targetProject.id,
      target_path: dst.relativePath,
    };
  }
  if (fs.statSync(src.targetReal).isDirectory() && isPathInside(src.targetReal, dst.targetReal)) {
    throw new Error(`Cannot ${op} a directory into itself: ${dst.relativePath}`);
  }
  if (fs.existsSync(dst.targetReal) && opts.overwrite !== true) {
    throw new Error(`Target already exists: ${dst.relativePath}. Set overwrite=true to replace.`);
  }

  fs.mkdirSync(path.dirname(dst.targetReal), { recursive: true });
  if (op === 'copy') {
    fs.cpSync(src.targetReal, dst.targetReal, { recursive: true, force: opts.overwrite === true });
  } else {
    if (fs.existsSync(dst.targetReal)) {
      fs.rmSync(dst.targetReal, { recursive: true, force: true });
    }
    try {
      fs.renameSync(src.targetReal, dst.targetReal);
    } catch (err) {
      if (err.code !== 'EXDEV') throw err;
      fs.cpSync(src.targetReal, dst.targetReal, { recursive: true, force: true });
      fs.rmSync(src.targetReal, { recursive: true, force: true });
    }
  }

  return {
    operation: op,
    source_project_id: sourceProject.id,
    source_path: src.relativePath,
    target_project_id: targetProject.id,
    target_path: dst.relativePath,
    _audit: {
      diff: `--- a/${sourceProject.id}:${src.relativePath}\n+++ b/${targetProject.id}:${dst.relativePath}\n@@ -0,0 +1,1 @@\n+${op}: ${src.relativePath} -> ${dst.relativePath}`,
      stats: { added: 0, removed: 0, files: 1 },
    },
  };
}

export function deleteProjectPaths(cfg, project, opts) {
  assertCanWrite(cfg, project);
  if (!Array.isArray(opts.paths) || opts.paths.length === 0 || opts.paths.length > 20) {
    throw new Error('paths must be an array of 1 to 20 relative paths.');
  }
  const resolved = opts.paths.map((p) => {
    const res = resolveSafeProjectPath(project, p);
    if (!res.relativePath || res.relativePath === '.git' || res.relativePath.startsWith('.git/')) {
      throw new Error(`Refusing to delete protected path: ${p}`);
    }
    const stat = fs.statSync(res.targetReal);
    if (stat.isDirectory() && opts.recursive !== true) {
      throw new Error(`Path '${res.relativePath}' is a directory. Set recursive=true to delete directories.`);
    }
    return res;
  });

  const diffChunks = [];
  let totalAdded = 0;
  let totalRemoved = 0;
  for (const item of resolved) {
    try {
      const stat = fs.statSync(item.targetReal);
      if (stat.isFile() && stat.size <= 256 * 1024) {
        const buf = fs.readFileSync(item.targetReal);
        if (!looksBinary(buf)) {
          const d = buildUnifiedDiff(item.relativePath, buf.toString('utf8'), null);
          if (d.diff) diffChunks.push(d.diff);
          totalAdded += d.added;
          totalRemoved += d.removed;
        }
      }
    } catch {}
    fs.rmSync(item.targetReal, { recursive: opts.recursive === true, force: false });
  }
  const combinedDiff = truncateDiff(diffChunks.join('\n\n'));
  return {
    project_id: project.id,
    deleted: resolved.map((r) => r.relativePath),
    _audit: {
      diff: combinedDiff || `--- a/${resolved.map((r) => r.relativePath).join(', ')}\n+++ /dev/null`,
      stats: { added: totalAdded, removed: totalRemoved, files: resolved.length },
    },
  };
}

export async function gitStatus(project) {
  const rootReal = canonicalDir(project.directory);
  const branchRes = await runGit(rootReal, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!branchRes.ok) {
    return { project_id: project.id, is_git: false, message: 'Directory is not a Git repository.' };
  }
  const st = await runGit(rootReal, ['status', '--porcelain=v1', '-uall']);
  const entries = st.stdout
    .split(/\r?\n/)
    .filter((l) => l.length > 0)
    .slice(0, 200)
    .map((line) => ({
      code: line.slice(0, 2),
      path: line.slice(3),
    }));
  return {
    project_id: project.id,
    is_git: true,
    branch: branchRes.stdout.trim(),
    clean: entries.length === 0,
    changes: entries,
  };
}

export async function gitDiff(project, opts = {}) {
  const rootReal = canonicalDir(project.directory);
  const args = ['diff'];
  if (opts.staged === true) args.push('--cached');
  if (opts.path) {
    const { relativePath } = resolveSafeProjectPath(project, opts.path, { allowMissingTarget: true });
    if (relativePath) {
      args.push('--', relativePath);
    }
  }
  const res = await runGit(rootReal, args, 15000);
  if (!res.ok) {
    throw new Error(res.stderr || 'git diff failed.');
  }
  const maxChars = 40000;
  const truncated = res.stdout.length > maxChars;
  return {
    project_id: project.id,
    staged: opts.staged === true,
    truncated,
    diff: truncated ? res.stdout.slice(0, maxChars) + '\n... (diff truncated)' : res.stdout,
  };
}

export async function runProjectCommand(cfg, project, opts) {
  assertCanExec(cfg, project);
  if (typeof opts.command !== 'string' || !opts.command.trim()) {
    throw new Error('command must be a non-empty string.');
  }
  const rootReal = canonicalDir(project.directory);
  const timeoutMs = Number.isInteger(opts.timeout_ms)
    ? Math.min(Math.max(opts.timeout_ms, 1000), 120000)
    : 30000;

  return await new Promise((resolve) => {
    const isPosix = process.platform !== 'win32';
    const child = spawn(opts.command, {
      cwd: rootReal,
      shell: true,
      detached: isPosix,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (!isPosix && child.pid) {
          spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
        } else if (isPosix && child.pid) {
          process.kill(-child.pid, 'SIGKILL');
        } else {
          child.kill('SIGKILL');
        }
      } catch {}
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      if (stdout.length < 30000) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 20000) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        project_id: project.id,
        command: opts.command,
        exit_code: -1,
        timed_out: false,
        stdout,
        stderr: err.message,
      });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        project_id: project.id,
        command: opts.command,
        exit_code: code ?? -1,
        timed_out: timedOut,
        stdout: stdout.slice(0, 30000),
        stderr: stderr.slice(0, 20000),
      });
    });
  });
}
