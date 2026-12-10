import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  ProjectStore,
  derivePermissions,
  validateProjectDirectory,
} from './core/project-store.mjs';
import {
  PolicyError,
  getGitSummary,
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
} from './core/workspace-ops.mjs';

const ROOT = fs.realpathSync(path.dirname(fileURLToPath(import.meta.url)));
const DATA_DIR = process.env.WEBCODEX_DATA_DIR
  ? path.resolve(process.env.WEBCODEX_DATA_DIR)
  : path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');
const ACTIVITY_FILE = path.join(DATA_DIR, 'activity.json');
const LOCK_FILE = path.join(DATA_DIR, 'server.lock');

const PORT = Number(process.env.PORT || 4317);
const HOST = '127.0.0.1';

// Acquire single-instance lock
for (let attempt = 0; ; attempt++) {
  try {
    fs.writeFileSync(LOCK_FILE, String(process.pid), { flag: 'wx' });
    break;
  } catch (e) {
    if (e.code !== 'EEXIST' || attempt > 0) throw e;
    const pid = Number(fs.readFileSync(LOCK_FILE, 'utf8').trim());
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) {
      try {
        process.kill(pid, 0);
        throw new Error('Backend already running');
      } catch (err) {
        if (err.code === 'EPERM') throw new Error('Backend already running');
        if (err.code !== 'ESRCH') throw err;
      }
    }
    try {
      fs.unlinkSync(LOCK_FILE);
    } catch {}
  }
}

function cleanupLock() {
  try {
    if (fs.existsSync(LOCK_FILE) && fs.readFileSync(LOCK_FILE, 'utf8') === String(process.pid)) {
      fs.unlinkSync(LOCK_FILE);
    }
  } catch {}
}
process.on('exit', cleanupLock);

const store = new ProjectStore(PROJECTS_FILE);
const startedAt = new Date().toISOString();
const runtimeFiles = ['server.mjs', 'core/project-store.mjs', 'core/workspace-ops.mjs'];
const loadedVersion = crypto
  .createHash('sha256')
  .update(Buffer.concat(runtimeFiles.map((f) => fs.readFileSync(path.join(ROOT, f)))))
  .digest('hex')
  .slice(0, 12);

let activity = [];
if (fs.existsSync(ACTIVITY_FILE)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(ACTIVITY_FILE, 'utf8'));
    if (Array.isArray(parsed)) activity = parsed.slice(0, 300);
  } catch {}
}

let lastMcpCallAt = null;
for (const entry of activity) {
  if (entry.at) {
    lastMcpCallAt = entry.at;
    break;
  }
}

function saveActivity() {
  try {
    const tmp = `${ACTIVITY_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(activity.slice(0, 300), null, 2), 'utf8');
    fs.renameSync(tmp, ACTIVITY_FILE);
  } catch {}
}

function recordActivity(entry) {
  const item = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    ...entry,
  };
  activity.unshift(item);
  if (activity.length > 300) activity.length = 300;
  lastMcpCallAt = item.at;
  saveActivity();
  return item;
}

function classifyToolCategory(toolName) {
  if (['write_file', 'apply_text_edits', 'apply_patch', 'move_or_copy_path', 'delete_paths'].includes(toolName)) {
    return 'write';
  }
  if (toolName === 'run_project_command') {
    return 'exec';
  }
  return 'read';
}

function summarizeTarget(args) {
  if (!args || typeof args !== 'object') return '';
  if (typeof args.path === 'string') return args.path;
  if (typeof args.source_path === 'string' && typeof args.target_path === 'string') {
    return `${args.source_path} -> ${args.target_path}`;
  }
  if (Array.isArray(args.files)) {
    return args.files.map((f) => (typeof f === 'string' ? f : f?.path || '')).filter(Boolean).join(', ');
  }
  if (Array.isArray(args.paths)) return args.paths.join(', ');
  if (typeof args.query === 'string') return `query: ${args.query}`;
  if (typeof args.command === 'string') return args.command.slice(0, 120);
  return '';
}

export async function dispatchMcpTool(toolName, args = {}) {
  const cfg = store.load();

  if (toolName === 'server_info') {
    return {
      name: 'web-codex',
      service: 'web-codex',
      version: '1.0.0',
      transport: 'stdio',
      backend_online: true,
      global_write_enabled: cfg.globalWriteEnabled,
      project_count: cfg.projects.length,
      last_mcp_call_at: lastMcpCallAt,
    };
  }

  if (toolName === 'list_projects') {
    const list = await Promise.all(
      cfg.projects.map(async (p) => {
        const perms = derivePermissions(p.mode);
        const dirOk = validateProjectDirectory(p.directory) === null;
        const git = dirOk ? await getGitSummary(p.directory) : { isGit: false, branch: null };
        return {
          id: p.id,
          name: p.name,
          mode: perms.mode,
          allow_write: cfg.globalWriteEnabled && perms.canWrite,
          allow_exec: cfg.globalWriteEnabled && perms.canExec,
          available: dirOk,
          git_branch: git.branch,
        };
      }),
    );
    return {
      global_write_enabled: cfg.globalWriteEnabled,
      projects: list,
    };
  }

  // Project-scoped tools
  const projectId = args.project_id || args.source_project_id;
  if (!projectId || typeof projectId !== 'string') {
    throw new Error('project_id is required.');
  }

  const { cfg: latestCfg, project } = store.getProject(projectId);
  const category = classifyToolCategory(toolName);
  const targetSummary = summarizeTarget(args);

  try {
    let result;
    switch (toolName) {
      case 'project_overview':
        result = await getProjectOverview(project);
        break;
      case 'list_files':
        result = listProjectFiles(project, args);
        break;
      case 'read_files':
        result = readProjectFiles(project, args.files);
        break;
      case 'search_text':
        result = searchProjectText(project, args);
        break;
      case 'git_status':
        result = await gitStatus(project);
        break;
      case 'git_diff':
        result = await gitDiff(project, args);
        break;
      case 'write_file':
        result = writeProjectFile(latestCfg, project, args);
        break;
      case 'apply_text_edits':
        result = applyTextEdits(latestCfg, project, args);
        break;
      case 'apply_patch':
        result = applyProjectPatch(latestCfg, project, args);
        break;
      case 'move_or_copy_path': {
        const targetId = args.target_project_id || project.id;
        const targetResolved = targetId === project.id ? project : store.getProject(targetId).project;
        result = moveOrCopyPath(latestCfg, project, targetResolved, args);
        break;
      }
      case 'delete_paths':
        result = deleteProjectPaths(latestCfg, project, args);
        break;
      case 'run_project_command':
        result = await runProjectCommand(latestCfg, project, args);
        break;
      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }

    const audit = result && result._audit ? result._audit : null;
    if (audit) delete result._audit;

    recordActivity({
      projectId: project.id,
      projectName: project.name,
      tool: toolName,
      category,
      status: 'ok',
      target: targetSummary,
      detail: result?.exit_code !== undefined ? `exit=${result.exit_code}` : 'ok',
      ...(audit ? { diff: audit.diff, stats: audit.stats } : {}),
    });

    return result;
  } catch (err) {
    const isBlocked = err instanceof PolicyError;
    recordActivity({
      projectId: project.id,
      projectName: project.name,
      tool: toolName,
      category,
      status: isBlocked ? 'blocked' : 'error',
      target: targetSummary,
      detail: err.message,
    });
    throw err;
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 10 * 1024 * 1024) {
      throw new Error('Request payload too large.');
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text);
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  } catch {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  if (!isAllowedOrigin(req.headers.origin)) {
    return sendJson(res, 403, { error: 'Forbidden cross-origin request' });
  }

  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  try {
    if (method === 'GET' && pathname === '/api/health') {
      const cfg = store.load();
      return sendJson(res, 200, {
        ok: true,
        service: 'web-codex',
        version: '1.0.0',
        loadedVersion,
        startedAt,
        projectCount: cfg.projects.length,
        lastMcpCallAt,
      });
    }

    if (method === 'GET' && pathname === '/api/state') {
      const cfg = store.load();
      const enriched = await Promise.all(
        cfg.projects.map(async (p) => {
          const dirErr = validateProjectDirectory(p.directory);
          const git = !dirErr ? await getGitSummary(p.directory) : { isGit: false, branch: null };
          return {
            ...p,
            ...derivePermissions(p.mode),
            available: !dirErr,
            error: dirErr || null,
            gitBranch: git.branch,
          };
        }),
      );
      return sendJson(res, 200, {
        backendUrl: cfg.backendUrl,
        globalWriteEnabled: cfg.globalWriteEnabled,
        projects: enriched,
        activityCount: activity.length,
        lastMcpCallAt,
      });
    }

    if (method === 'POST' && pathname === '/api/settings') {
      const body = await readBody(req);
      const cfg = store.load();
      if (typeof body.globalWriteEnabled === 'boolean') {
        cfg.globalWriteEnabled = body.globalWriteEnabled;
      }
      store.save(cfg);
      return sendJson(res, 200, { ok: true, globalWriteEnabled: cfg.globalWriteEnabled });
    }

    if (method === 'POST' && pathname === '/api/projects') {
      const body = await readBody(req);
      const created = store.addProject({
        id: body.id,
        name: body.name,
        directory: body.directory,
        mode: body.mode, // defaults to 'readonly'
      });
      return sendJson(res, 201, { ok: true, project: created });
    }

    const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
    if (projectMatch) {
      const id = decodeURIComponent(projectMatch[1]);
      if (method === 'PUT' || method === 'PATCH') {
        const body = await readBody(req);
        const updated = store.updateProject(id, body);
        return sendJson(res, 200, { ok: true, project: updated });
      }
      if (method === 'DELETE') {
        const removed = store.removeProject(id);
        return sendJson(res, 200, { ok: true, removed });
      }
    }

    if (method === 'GET' && pathname === '/api/activity') {
      const projectId = url.searchParams.get('projectId') || '';
      const filter = url.searchParams.get('filter') || 'all';
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 100), 1), 300);
      let items = activity;
      if (projectId) items = items.filter((i) => i.projectId === projectId);
      if (filter === 'changes') {
        items = items.filter((i) => i.category === 'write' || i.category === 'exec' || i.status !== 'ok');
      } else if (filter === 'blocked') {
        items = items.filter((i) => i.status === 'blocked' || i.status === 'error');
      }
      const projected = items.slice(0, limit).map(({ diff, ...rest }) => ({
        ...rest,
        hasDiff: Boolean(diff && diff.length > 0),
      }));
      return sendJson(res, 200, { items: projected, total: items.length });
    }

    const actDetailMatch = pathname.match(/^\/api\/activity\/([^/]+)$/);
    if (method === 'GET' && actDetailMatch) {
      const id = decodeURIComponent(actDetailMatch[1]);
      const found = activity.find((i) => i.id === id);
      if (!found) return sendJson(res, 404, { error: 'Activity record not found' });
      return sendJson(res, 200, { item: found });
    }

    if (method === 'POST' && pathname === '/api/activity/clear') {
      activity = [];
      saveActivity();
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/mcp/call') {
      const body = await readBody(req);
      if (!body || typeof body.tool !== 'string') {
        return sendJson(res, 400, { error: 'tool name is required' });
      }
      const result = await dispatchMcpTool(body.tool, body.arguments || {});
      return sendJson(res, 200, { ok: true, result });
    }

    if (method === 'POST' && pathname === '/api/shutdown') {
      sendJson(res, 200, { ok: true });
      setTimeout(() => {
        server.close(() => {
          cleanupLock();
          process.exit(0);
        });
        setTimeout(() => {
          cleanupLock();
          process.exit(0);
        }, 500);
      }, 40);
      return;
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    const status = err instanceof PolicyError ? 403 : 400;
    return sendJson(res, status, { error: err.message, code: err.code || 'BAD_REQUEST' });
  }
});

if (process.env.WEBCODEX_NO_LISTEN !== '1') {
  server.listen(PORT, HOST, () => {
    process.stdout.write(`web-codex backend listening on http://${HOST}:${PORT}\n`);
  });
}
