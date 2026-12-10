import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARCH_FILE = path.join(ROOT, 'docs', 'ARCHITECTURE.md');

const SOURCE_FILES = [
  'server.mjs',
  'core/project-store.mjs',
  'core/workspace-ops.mjs',
  'tunnel/mcp-server.mjs',
  'tunnel/test-local.mjs',
  'windows/desktop/WebCodexData.cs',
  'windows/desktop/WebCodexWindow.cs',
  'windows/desktop/build.ps1',
  'windows/start-tunnel.ps1',
  'linux/cli/web-codex.mjs',
  'linux/vault.mjs',
  'linux/install.sh',
  'linux/start-tunnel.sh',
  'scripts/update-architecture.mjs',
  '.githooks/pre-commit',
  '.githooks/prepare-commit-msg',
  'test/workspace-ops.test.mjs',
  'test/mcp-server.test.mjs',
  'test/cli-and-vault.test.mjs',
];

function countLines(filePath) {
  const full = path.join(ROOT, filePath);
  if (!fs.existsSync(full)) return 0;
  return fs.readFileSync(full, 'utf8').split(/\r?\n/).length;
}

function extractExports(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return [];
  const text = fs.readFileSync(full, 'utf8');
  const names = [];
  const re = /^export\s+(?:async\s+)?(?:function|class|const)\s+([A-Za-z0-9_]+)/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    names.push(m[1]);
  }
  return names;
}

function extractCSharpClasses(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return [];
  const text = fs.readFileSync(full, 'utf8');
  const names = [];
  const re = /^\s*(?:public\s+|internal\s+|private\s+)?(?:static\s+|sealed\s+)?class\s+([A-Za-z0-9_]+)/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    names.push(m[1]);
  }
  return names;
}

function extractHttpRoutes() {
  const text = fs.readFileSync(path.join(ROOT, 'server.mjs'), 'utf8');
  const routes = [];
  const seen = new Set();

  const exactRe = /method\s*===\s*'([A-Z]+)'\s*&&\s*pathname\s*===\s*'([^']+)'/g;
  let m;
  while ((m = exactRe.exec(text)) !== null) {
    const key = `${m[1]} ${m[2]}`;
    if (!seen.has(key)) {
      seen.add(key);
      routes.push({ method: m[1], path: m[2] });
    }
  }

  if (text.includes('/^\\/api\\/projects\\/([^/]+)$/')) {
    routes.push({ method: 'PUT / PATCH', path: '/api/projects/:id' });
    routes.push({ method: 'DELETE', path: '/api/projects/:id' });
  }
  if (text.includes('/^\\/api\\/activity\\/([^/]+)$/')) {
    routes.push({ method: 'GET', path: '/api/activity/:id' });
  }
  return routes;
}

function extractMcpTools() {
  const text = fs.readFileSync(path.join(ROOT, 'tunnel', 'mcp-server.mjs'), 'utf8');
  const tools = [];
  const blockMatch = text.match(/const TOOL_DEFS = \[([\s\S]*?)\n\];/);
  if (!blockMatch) return tools;
  const block = blockMatch[1];
  const entryRe = /\[\s*'([a-z0-9_]+)',\s*'([^']+)',[\s\S]*?(true|false),?\s*\]/g;
  let m;
  while ((m = entryRe.exec(block)) !== null) {
    tools.push({
      name: m[1],
      description: m[2],
      readOnly: m[3] === 'true',
    });
  }
  return tools;
}

function buildAutoSection() {
  const fileRows = SOURCE_FILES.filter((f) => fs.existsSync(path.join(ROOT, f))).map((f) => {
    const lines = countLines(f);
    let symbols = [];
    if (f.endsWith('.mjs')) symbols = extractExports(f);
    else if (f.endsWith('.cs')) symbols = extractCSharpClasses(f);
    const symText = symbols.length > 0 ? symbols.map((s) => `\`${s}\``).join(', ') : '—';
    return `| \`${f}\` | ${lines} | ${symText} |`;
  });

  const routes = extractHttpRoutes();
  const routeRows = routes.map((r) => `| \`${r.method}\` | \`${r.path}\` |`);

  const tools = extractMcpTools();
  const toolRows = tools.map(
    (t) => `| \`${t.name}\` | ${t.readOnly ? '只读' : '写入 / 执行'} | ${t.description} |`,
  );

  return [
    '### 4.1 源码模块与核心符号',
    '',
    '| 文件路径 | 行数 | 导出符号 / 核心类 |',
    '| --- | ---: | --- |',
    ...fileRows,
    '',
    '### 4.2 本地后台 HTTP API（`127.0.0.1:4317`）',
    '',
    '| 方法 | 路径 |',
    '| --- | --- |',
    ...routeRows,
    '',
    `### 4.3 MCP 工具清单（共 ${tools.length} 个）`,
    '',
    '| 工具名 | 类型 | 说明 |',
    '| --- | --- | --- |',
    ...toolRows,
  ].join('\n');
}

function main() {
  if (!fs.existsSync(ARCH_FILE)) {
    throw new Error(`Architecture doc not found: ${ARCH_FILE}`);
  }
  const current = fs.readFileSync(ARCH_FILE, 'utf8');
  const startMarker = '<!-- AUTO:BEGIN -->';
  const endMarker = '<!-- AUTO:END -->';
  const startIdx = current.indexOf(startMarker);
  const endIdx = current.indexOf(endMarker);
  if (startIdx < 0 || endIdx < 0 || endIdx < startIdx) {
    throw new Error('Missing <!-- AUTO:BEGIN --> / <!-- AUTO:END --> markers in docs/ARCHITECTURE.md');
  }

  const generated = buildAutoSection();
  const updated =
    current.slice(0, startIdx + startMarker.length) +
    '\n' +
    generated +
    '\n' +
    current.slice(endIdx);

  if (updated !== current) {
    fs.writeFileSync(ARCH_FILE, updated, 'utf8');
    process.stdout.write('Updated docs/ARCHITECTURE.md\n');
  } else {
    process.stdout.write('docs/ARCHITECTURE.md is already up to date\n');
  }
}

main();
