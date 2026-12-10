import readline from 'node:readline';

const BACKEND_URL = process.env.WEBCODEX_BACKEND_URL || 'http://127.0.0.1:4317';
const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const objSchema = (properties = {}, required = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

const strSchema = (description, maxLength = 500) => ({
  type: 'string',
  description,
  minLength: 1,
  maxLength,
});

const projectIdProp = strSchema('Approved project ID from list_projects (never an absolute filesystem path).', 80);

const TOOL_DEFS = [
  [
    'server_info',
    'Check local web-codex backend health, global write switch, and mounted project count.',
    objSchema(),
    true,
  ],
  [
    'list_projects',
    'List all locally mounted projects, their IDs, permission modes (readonly / readwrite / super), and Git branches.',
    objSchema(),
    true,
  ],
  [
    'project_overview',
    'Get top-level directory entries, manifest files, and Git branch/dirty status for a project.',
    objSchema({ project_id: projectIdProp }, ['project_id']),
    true,
  ],
  [
    'list_files',
    'List files and directories inside a project with optional subpath, depth, and glob filter.',
    objSchema(
      {
        project_id: projectIdProp,
        path: { type: 'string', description: 'Optional relative directory path within the project.', maxLength: 500 },
        max_depth: { type: 'integer', minimum: 1, maximum: 10 },
        limit: { type: 'integer', minimum: 1, maximum: 500 },
        glob: { type: 'string', description: 'Optional glob filter like *.ts or src/**/*.js.', maxLength: 200 },
        include_hidden: { type: 'boolean' },
      },
      ['project_id'],
    ),
    true,
  ],
  [
    'read_files',
    'Read 1 to 10 project files in a batch, returning content, line range, and sha256 digest for safe editing.',
    objSchema(
      {
        project_id: projectIdProp,
        files: {
          type: 'array',
          minItems: 1,
          maxItems: 10,
          items: {
            type: 'object',
            properties: {
              path: strSchema('Relative file path inside the project.', 500),
              start_line: { type: 'integer', minimum: 1 },
              end_line: { type: 'integer', minimum: 1 },
            },
            required: ['path'],
            additionalProperties: false,
          },
        },
      },
      ['project_id', 'files'],
    ),
    true,
  ],
  [
    'search_text',
    'Search text or regular expressions across files in a project.',
    objSchema(
      {
        project_id: projectIdProp,
        query: strSchema('Text or regex pattern to search for.', 500),
        path: { type: 'string', description: 'Optional relative file or directory scope.', maxLength: 500 },
        file_glob: { type: 'string', description: 'Optional filename/path glob filter.', maxLength: 200 },
        is_regex: { type: 'boolean' },
        case_sensitive: { type: 'boolean' },
        max_matches: { type: 'integer', minimum: 1, maximum: 200 },
      },
      ['project_id', 'query'],
    ),
    true,
  ],
  [
    'write_file',
    'Create, overwrite, or append to a file in a readwrite or super project.',
    objSchema(
      {
        project_id: projectIdProp,
        path: strSchema('Relative file path inside the project.', 500),
        content: { type: 'string', description: 'UTF-8 text content to write.', maxLength: 2000000 },
        mode: { type: 'string', enum: ['create', 'overwrite', 'append'] },
        expected_sha256: { type: 'string', description: 'Optional SHA-256 from read_files to prevent stale overwrites.', maxLength: 64 },
      },
      ['project_id', 'path', 'content'],
    ),
    false,
  ],
  [
    'apply_text_edits',
    'Apply one or more exact text replacements atomically to a file in a readwrite or super project.',
    objSchema(
      {
        project_id: projectIdProp,
        path: strSchema('Relative file path inside the project.', 500),
        expected_sha256: { type: 'string', description: 'Optional SHA-256 from read_files.', maxLength: 64 },
        edits: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: {
            type: 'object',
            properties: {
              old_text: { type: 'string', minLength: 1, maxLength: 500000 },
              new_text: { type: 'string', maxLength: 500000 },
              replace_all: { type: 'boolean' },
            },
            required: ['old_text', 'new_text'],
            additionalProperties: false,
          },
        },
      },
      ['project_id', 'path', 'edits'],
    ),
    false,
  ],
  [
    'apply_patch',
    'Apply a multi-file patch (Unified Diff or *** Begin Patch format) to a readwrite or super project.',
    objSchema(
      {
        project_id: projectIdProp,
        patch: strSchema('Unified Diff or *** Begin Patch formatted patch text.', 1000000),
      },
      ['project_id', 'patch'],
    ),
    false,
  ],
  [
    'move_or_copy_path',
    'Move/rename a file or directory within a writable project, or copy across mounted projects.',
    objSchema(
      {
        source_project_id: projectIdProp,
        target_project_id: { type: 'string', description: 'Defaults to source_project_id if omitted.', maxLength: 80 },
        source_path: strSchema('Relative source path.', 500),
        target_path: strSchema('Relative destination path.', 500),
        operation: { type: 'string', enum: ['move', 'copy'] },
        overwrite: { type: 'boolean' },
      },
      ['source_project_id', 'source_path', 'target_path'],
    ),
    false,
  ],
  [
    'delete_paths',
    'Delete one or more files or directories in a readwrite or super project.',
    objSchema(
      {
        project_id: projectIdProp,
        paths: {
          type: 'array',
          minItems: 1,
          maxItems: 20,
          items: strSchema('Relative path to delete.', 500),
        },
        recursive: { type: 'boolean' },
      },
      ['project_id', 'paths'],
    ),
    false,
  ],
  [
    'git_status',
    'Inspect Git branch and working tree changes for a project.',
    objSchema({ project_id: projectIdProp }, ['project_id']),
    true,
  ],
  [
    'git_diff',
    'Inspect Git diff (working tree or staged) for a project or specific file.',
    objSchema(
      {
        project_id: projectIdProp,
        path: { type: 'string', description: 'Optional relative path filter.', maxLength: 500 },
        staged: { type: 'boolean' },
      },
      ['project_id'],
    ),
    true,
  ],
  [
    'run_project_command',
    'Execute a command or test suite inside a project (only allowed when project is in Super Mode).',
    objSchema(
      {
        project_id: projectIdProp,
        command: strSchema('Shell command to execute inside the project root.', 2000),
        timeout_ms: { type: 'integer', minimum: 1000, maximum: 120000 },
      },
      ['project_id', 'command'],
    ),
    false,
  ],
];

const TOOLS = TOOL_DEFS.map(([name, description, inputSchema, readOnlyHint]) => ({
  name,
  description,
  inputSchema,
  annotations: {
    readOnlyHint,
    destructiveHint: ['write_file', 'apply_text_edits', 'apply_patch', 'move_or_copy_path', 'delete_paths', 'run_project_command'].includes(name),
    idempotentHint: readOnlyHint,
    openWorldHint: name === 'run_project_command',
  },
}));

async function callBackend(toolName, args) {
  let u;
  try {
    u = new URL(BACKEND_URL);
  } catch {
    throw new Error('Invalid WEBCODEX_BACKEND_URL');
  }
  if (u.protocol !== 'http:' || (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost')) {
    throw new Error('Backend URL must be an HTTP loopback address.');
  }
  const res = await fetch(`${u.origin}/api/mcp/call`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(130000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tool: toolName, arguments: args || {} }),
  });
  const text = await res.text();
  let parsed = {};
  try {
    parsed = JSON.parse(text);
  } catch {}
  if (!res.ok) {
    throw new Error(parsed.error || `Backend error (${res.status})`);
  }
  return parsed.result;
}

function respond(id, result, error) {
  const payload = { jsonrpc: '2.0', id, ...(error ? { error } : { result }) };
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

async function handleMessage(msg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    respond(msg?.id ?? null, null, { code: -32600, message: 'Invalid Request' });
    return;
  }
  if (!('id' in msg)) return; // notification

  if (msg.method === 'initialize') {
    const reqVer = msg.params?.protocolVersion;
    const protocolVersion = SUPPORTED_VERSIONS.includes(reqVer) ? reqVer : SUPPORTED_VERSIONS[0];
    return respond(msg.id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'web-codex', version: '1.0.0' },
      instructions:
        'web-codex provides multi-project local file access. Call list_projects first to see mounted project IDs and their permission modes (readonly, readwrite, or super). Read-only projects allow inspection and Git queries only; write/edit/delete operations require readwrite or super mode; run_project_command requires super mode. Use read_files before editing to obtain sha256 digests.',
    });
  }

  if (msg.method === 'ping') {
    return respond(msg.id, {});
  }

  if (msg.method === 'tools/list') {
    return respond(msg.id, { tools: TOOLS });
  }

  if (msg.method === 'tools/call') {
    const toolName = msg.params?.name;
    const args = msg.params?.arguments ?? {};
    if (!TOOLS.some((t) => t.name === toolName)) {
      return respond(msg.id, {
        content: [{ type: 'text', text: `Unknown tool: ${toolName}` }],
        isError: true,
      });
    }
    try {
      const result = await callBackend(toolName, args);
      return respond(msg.id, {
        content: [{ type: 'text', text: JSON.stringify(result) }],
        structuredContent: result,
        isError: false,
      });
    } catch (err) {
      return respond(msg.id, {
        content: [{ type: 'text', text: err.message }],
        isError: true,
      });
    }
  }

  respond(msg.id, null, { code: -32601, message: 'Method not found' });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let queue = Promise.resolve();
rl.on('line', (line) => {
  queue = queue
    .then(async () => {
      if (Buffer.byteLength(line) > 4 * 1024 * 1024) {
        respond(null, null, { code: -32600, message: 'Request too large' });
        return;
      }
      if (!line.trim()) return;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        respond(null, null, { code: -32700, message: 'Parse error' });
        return;
      }
      await handleMessage(parsed);
    })
    .catch((err) => {
      process.stderr.write(`MCP error: ${err.message}\n`);
    });
});
