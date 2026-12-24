import fs from 'node:fs';
import path from 'node:path';

export const VALID_MODES = ['readonly', 'readwrite', 'super'];
export const DEFAULT_BACKEND_URL = 'http://127.0.0.1:4317';

export function normalizeMode(mode) {
  if (typeof mode === 'string' && VALID_MODES.includes(mode)) {
    return mode;
  }
  return 'readonly';
}

export function derivePermissions(mode) {
  const m = normalizeMode(mode);
  return {
    mode: m,
    canRead: true,
    canWrite: m === 'readwrite' || m === 'super',
    canExec: m === 'super',
  };
}

export function isSamePath(a, b) {
  if (process.platform === 'win32') {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

export function isPathInside(rootDir, targetPath) {
  const rel = path.relative(rootDir, targetPath);
  if (rel === '') return true;
  if (rel.startsWith('..') || path.isAbsolute(rel)) return false;
  return true;
}

export function validateProjectDirectory(directory) {
  if (typeof directory !== 'string' || !directory.trim()) {
    return 'Project directory is required.';
  }
  const raw = directory.trim();
  if (raw.startsWith('\\\\') || raw.startsWith('//')) {
    return 'UNC network paths are not supported. Please choose a local disk directory.';
  }
  let full;
  try {
    full = path.resolve(raw).replace(/[\\/]+$/, '') || path.resolve(raw);
  } catch (e) {
    return `Invalid project directory path: ${e.message}`;
  }
  const parsedRoot = path.parse(full).root.replace(/[\\/]+$/, '');
  if (parsedRoot && isSamePath(full, parsedRoot)) {
    return 'Drive root directories are not allowed. Please choose a specific project folder.';
  }
  if (process.platform === 'win32') {
    const blockedEnv = [
      process.env.SystemRoot,
      process.env.WINDIR,
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
    ].filter(Boolean);
    for (const sys of blockedEnv) {
      const normalizedSys = path.resolve(sys).replace(/[\\/]+$/, '');
      if (isSamePath(full, normalizedSys) || isPathInside(normalizedSys, full)) {
        return 'Windows system or Program Files directories are not allowed.';
      }
    }
  } else {
    const blockedPosix = ['/bin', '/sbin', '/boot', '/dev', '/etc', '/lib', '/lib64', '/proc', '/sys', '/usr'];
    for (const sys of blockedPosix) {
      if (full === sys || full.startsWith(`${sys}/`)) {
        return `System directory '${sys}' is not allowed as a project root.`;
      }
    }
  }
  if (!fs.existsSync(full)) {
    return 'Project directory does not exist.';
  }
  const stat = fs.statSync(full);
  if (!stat.isDirectory()) {
    return 'Project path must be a directory.';
  }
  return null;
}

export function canonicalDir(directory) {
  return fs.realpathSync.native(path.resolve(directory));
}

export function normalizeProjectId(rawId, fallbackName = 'project') {
  const base = (rawId || fallbackName || 'project')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return base || 'project';
}

export function resolveSafeProjectPath(project, relativePath = '', { allowMissingTarget = false } = {}) {
  const rootReal = canonicalDir(project.directory);
  if (relativePath === undefined || relativePath === null || relativePath === '') {
    return { rootReal, targetReal: rootReal, relativePath: '' };
  }
  if (typeof relativePath !== 'string') {
    throw new Error('Path must be a string.');
  }
  const trimmed = relativePath.trim();
  if (path.isAbsolute(trimmed) || /^[a-zA-Z]:/.test(trimmed) || trimmed.startsWith('\\\\')) {
    throw new Error('Absolute paths are not allowed. Use a path relative to the project root.');
  }
  const joined = path.resolve(rootReal, trimmed);
  if (!isPathInside(rootReal, joined)) {
    throw new Error('Path escapes the project root directory.');
  }

  // Check existing components for symlink escape
  if (fs.existsSync(joined)) {
    const targetReal = fs.realpathSync.native(joined);
    if (!isPathInside(rootReal, targetReal)) {
      throw new Error('Symlink target escapes the project root directory.');
    }
    return {
      rootReal,
      targetReal,
      relativePath: path.relative(rootReal, targetReal).replace(/\\/g, '/'),
    };
  }

  if (!allowMissingTarget) {
    throw new Error(`Path does not exist: ${trimmed}`);
  }

  // Walk up to nearest existing ancestor and verify it's inside rootReal
  let cursor = path.dirname(joined);
  while (cursor && !fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  if (!fs.existsSync(cursor)) {
    throw new Error('Parent directory cannot be resolved.');
  }
  const ancestorReal = fs.realpathSync.native(cursor);
  if (!isPathInside(rootReal, ancestorReal)) {
    throw new Error('Parent directory escapes the project root via symlink.');
  }
  const relFromAncestor = path.relative(cursor, joined);
  const targetReal = path.resolve(ancestorReal, relFromAncestor);
  if (!isPathInside(rootReal, targetReal)) {
    throw new Error('Target path escapes the project root directory.');
  }
  return {
    rootReal,
    targetReal,
    relativePath: path.relative(rootReal, targetReal).replace(/\\/g, '/'),
  };
}

let atomicTmpSeq = 0;

export function atomicWriteFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.webcodex-tmp-${process.pid}-${Date.now()}-${++atomicTmpSeq}`;
  fs.writeFileSync(tmp, content);
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(tmp, filePath);
      break;
    } catch (e) {
      if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || attempt >= 5) {
        try {
          fs.unlinkSync(tmp);
        } catch {}
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30 * (attempt + 1));
    }
  }
}

export class ProjectStore {
  constructor(configPath) {
    this.configPath = configPath;
  }

  ensureDir() {
    fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
  }

  load() {
    this.ensureDir();
    if (!fs.existsSync(this.configPath)) {
      const initial = {
        backendUrl: DEFAULT_BACKEND_URL,
        globalWriteEnabled: true,
        projects: [],
      };
      this.save(initial);
      return initial;
    }
    const raw = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
    const projects = Array.isArray(raw.projects)
      ? raw.projects.map((p) => ({
          id: String(p.id || ''),
          name: String(p.name || p.id || ''),
          directory: String(p.directory || '').replace(/\\/g, '/'),
          mode: normalizeMode(p.mode),
          addedAt: p.addedAt || new Date().toISOString(),
        }))
      : [];
    return {
      backendUrl: typeof raw.backendUrl === 'string' && raw.backendUrl ? raw.backendUrl : DEFAULT_BACKEND_URL,
      globalWriteEnabled: raw.globalWriteEnabled !== false,
      projects,
    };
  }

  save(data) {
    this.ensureDir();
    const payload = {
      backendUrl: data.backendUrl || DEFAULT_BACKEND_URL,
      globalWriteEnabled: data.globalWriteEnabled !== false,
      projects: (data.projects || []).map((p) => ({
        id: p.id,
        name: p.name,
        directory: String(p.directory).replace(/\\/g, '/'),
        mode: normalizeMode(p.mode),
        addedAt: p.addedAt || new Date().toISOString(),
      })),
    };
    atomicWriteFile(this.configPath, Buffer.from(JSON.stringify(payload, null, 2), 'utf8'));
    return payload;
  }

  getProject(id) {
    const cfg = this.load();
    const project = cfg.projects.find((p) => p.id === id);
    if (!project) {
      throw new Error(`Project '${id}' is not registered.`);
    }
    const dirErr = validateProjectDirectory(project.directory);
    if (dirErr) {
      throw new Error(`Project '${id}' directory invalid: ${dirErr}`);
    }
    return { cfg, project: { ...project, ...derivePermissions(project.mode) } };
  }

  addProject({ id, name, directory, mode }) {
    const dirErr = validateProjectDirectory(directory);
    if (dirErr) throw new Error(dirErr);
    const canon = canonicalDir(directory).replace(/\\/g, '/');
    const cfg = this.load();
    if (cfg.projects.some((p) => isSamePath(p.directory, canon))) {
      throw new Error('This directory is already registered.');
    }
    const projectName = (name && String(name).trim()) || path.basename(canon) || 'Project';
    let projectId = id ? String(id).trim() : normalizeProjectId(projectName);
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(projectId)) {
      throw new Error('Project ID must be 1-80 characters of letters, numbers, hyphens, or underscores.');
    }
    if (cfg.projects.some((p) => p.id === projectId)) {
      if (id) {
        throw new Error(`Project ID '${projectId}' already exists.`);
      }
      let n = 2;
      while (cfg.projects.some((p) => p.id === `${projectId}-${n}`)) n++;
      projectId = `${projectId}-${n}`;
    }
    const entry = {
      id: projectId,
      name: projectName,
      directory: canon,
      mode: normalizeMode(mode), // defaults to 'readonly'
      addedAt: new Date().toISOString(),
    };
    cfg.projects.push(entry);
    this.save(cfg);
    return entry;
  }

  updateProject(id, patch) {
    const cfg = this.load();
    const idx = cfg.projects.findIndex((p) => p.id === id);
    if (idx < 0) throw new Error(`Project '${id}' not found.`);
    const current = cfg.projects[idx];
    const next = { ...current };
    if (patch.name !== undefined) {
      const n = String(patch.name).trim();
      if (!n) throw new Error('Project name cannot be empty.');
      next.name = n;
    }
    if (patch.directory !== undefined) {
      const dirErr = validateProjectDirectory(patch.directory);
      if (dirErr) throw new Error(dirErr);
      const canon = canonicalDir(patch.directory).replace(/\\/g, '/');
      if (cfg.projects.some((p, i) => i !== idx && isSamePath(p.directory, canon))) {
        throw new Error('Another project already uses this directory.');
      }
      next.directory = canon;
    }
    if (patch.mode !== undefined) {
      if (!VALID_MODES.includes(patch.mode)) {
        throw new Error(`Invalid mode '${patch.mode}'. Expected readonly, readwrite, or super.`);
      }
      next.mode = patch.mode;
    }
    cfg.projects[idx] = next;
    this.save(cfg);
    return next;
  }

  removeProject(id) {
    const cfg = this.load();
    const idx = cfg.projects.findIndex((p) => p.id === id);
    if (idx < 0) throw new Error(`Project '${id}' not found.`);
    const [removed] = cfg.projects.splice(idx, 1);
    this.save(cfg);
    return removed;
  }
}
