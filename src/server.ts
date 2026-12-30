import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { execFile } from 'node:child_process';
import { accessSync, constants, existsSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const VERSION = '0.1.0';
const PIN = '0.0.28';
const WIN = process.platform === 'win32';
const params = parseArgs({
  options: {
    project: { type: 'string' },
    blood: { type: 'string' },
    doctor: { type: 'string' },
    version: { type: 'boolean' },
    help: { type: 'boolean' },
  },
}).values;
if (params.version || params.help) {
  console.log(
    'BloodSense ' +
      VERSION +
      (params.help
        ? '\nnode dist/server.mjs [--project DIR] [--blood ABSOLUTE_PATH] [--doctor ABSOLUTE_PATH]'
        : '')
  );
  process.exit(0);
}
const root = realpathSync(resolve(params.project ?? process.cwd()));
if (!statSync(root).isDirectory()) throw Error('Project root must be a directory.');
const core = join(dirname(fileURLToPath(import.meta.url)), WIN ? 'sense-core.exe' : 'sense-core');

function program(input: string): string {
  if (!isAbsolute(input)) throw Error('Configure an absolute executable path.');
  const path = realpathSync(input);
  accessSync(path, constants.X_OK);
  if (!statSync(path).isFile() || (WIN && !path.toLowerCase().endsWith('.exe'))) {
    throw Error('Expected an executable file.');
  }
  return path;
}

function findBlood(): string {
  const explicit = params.blood ?? process.env.BLOOD_BIN;
  if (explicit) return program(explicit);
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute);
  dirs.push(
    WIN
      ? join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'Programs', 'Blood', 'bin')
      : join(homedir(), '.blood', 'bin')
  );
  for (const dir of dirs) {
    try {
      return program(join(dir, WIN ? 'blood.exe' : 'blood'));
    } catch {
      /* try the next directory */
    }
  }
  throw Error('Blood was not found. Run Blood Doctor option 1 or configure --blood.');
}

type Json = Record<string, unknown>;
const env = { ...process.env, BLOOD_OFFLINE: '1', BLOOD_TOOLCHAIN_AUTO: '0', NO_COLOR: '1' };
// Let the project pin select the compiler. Never prompt or fetch a toolchain.
Reflect.deleteProperty(env, 'BLOOD_TOOLCHAIN');

async function invoke(exe: string, args: string[], signal: AbortSignal, input?: string) {
  return new Promise<{ code: number; data: Json }>((accept, reject) => {
    const child = execFile(
      exe,
      args,
      {
        cwd: root,
        env,
        windowsHide: true,
        shell: false,
        encoding: 'utf8',
        signal,
        timeout: 30_000,
        maxBuffer: 4 * 1024 * 1024,
        killSignal: 'SIGKILL',
      },
      (err, stdout, stderr) => {
        // Nonzero compiler exits often carry the most useful JSON.
        if (err && (typeof err.code !== 'number' || err.killed || err.signal)) {
          reject(
            Error(
              basename(exe) +
                ' stopped: ' +
                (err.killed ? 'timeout or cancellation' : (err.code ?? 'run failed'))
            )
          );
          return;
        }
        const code = err ? Number(err.code) : 0;
        try {
          const data = JSON.parse(stdout || stderr);
          if (typeof data !== 'object' || !data || Array.isArray(data)) throw Error();
          accept({ code, data });
        } catch {
          reject(
            Error(
              basename(exe) +
                ' did not return valid JSON (exit ' +
                code +
                '). ' +
                (stderr || stdout).trim().slice(0, 1200)
            )
          );
        }
      }
    );
    child.stdin?.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') reject(error);
    });
    child.stdin?.end(input);
  });
}
function requireSuccess(reply: { code: number; data: Json }) {
  if (reply.code || reply.data.ok === false) {
    throw Error(
      String(reply.data.message ?? reply.data.error ?? 'Blood returned exit ' + reply.code).slice(
        0,
        1200
      )
    );
  }
  return reply.data;
}
function isPackage() {
  return ['package.blood', 'workspace.blood'].some(
    (file) => existsSync(join(root, file)) && statSync(join(root, file)).isFile()
  );
}

const noArgs = z.strictObject({});
const topics = [
  'list',
  'overview',
  'std',
  'language',
  'ownership',
  'effects',
  'bytes',
  'packages',
  'concurrency',
  'testing',
  'ui',
  'perf',
  'ffi',
  'style',
  'naming',
  'traps',
  'upgrading',
] as const;
const symbol = z
  .string()
  .min(1)
  .max(180)
  .regex(/^[a-zA-Z_][a-zA-Z_0-9]*(?:\.[a-zA-Z_][a-zA-Z_0-9]*)*$/);
const checkResult = z.object({
  ok: z.boolean(),
  count: z.number().int(),
  omitted: z.number().int(),
  diagnostics: z.array(
    z.object({
      code: z.string(),
      message: z.string(),
      raw: z.string(),
      expected: z.string(),
      found: z.string(),
      location: z.object({ file: z.string(), line: z.number(), column: z.number() }).nullable(),
      suggestion: z.string(),
    })
  ),
});

// The compiler synchronizes its store on reads. Serialize all workspace access.
let queue = Promise.resolve();
function request(signal: AbortSignal, operation: (blood: string, version: string) => Promise<Json>) {
  const task = queue.then(async () => {
    signal.throwIfAborted();
    const blood = findBlood();
    const { version } = z
      .object({ version: z.string() })
      .parse(requireSuccess(await invoke(blood, ['--json', '--version'], signal)));
    const result = { compiler: version, ...(await operation(blood, version)) };
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result) }],
      structuredContent: result,
    };
  });
  queue = task.then(
    () => {},
    () => {}
  );
  return task.catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unexpected BloodSense error';
    return { isError: true, content: [{ type: 'text' as const, text: message.slice(0, 1500) }] };
  });
}

function createServer() {
  const server = new McpServer(
    { name: 'blood-sense', version: VERSION },
    {
      instructions:
        'Use blood_environment first. Consult blood_docs and blood_lookup before guessing APIs. After editing the chosen project, call blood_check. A type check does not execute tests or link a binary.',
      maxToolInputElements: 32,
    }
  );
  server.registerTool(
    'blood_environment',
    {
      title: 'Inspect Blood environment',
      inputSchema: noArgs,
      description:
        'Show the local compiler, project, and optional Blood Doctor quick-check results. Does not install dependencies.',
    },
    (_, ctx) =>
      request(ctx.mcpReq.signal, async (blood, version) => {
        const result: Json = {
          project: root,
          platform: process.platform,
          blood,
          manifest: isPackage(),
          core: existsSync(core),
          testedVersion: PIN,
          versionMatches: version === PIN,
          doctor: null,
        };
        if (params.doctor) {
          const doctor = await invoke(program(params.doctor), ['check', '--json'], ctx.mcpReq.signal);
          result.doctor = { exitCode: doctor.code, report: doctor.data };
        }
        return result;
      })
  );

  server.registerTool(
    'blood_docs',
    {
      title: 'Read Blood language guides',
      description:
        'Read a guide from the installed compiler. Use list for topics, std for APIs, ownership for moves and borrows.',
      inputSchema: z.strictObject({ topic: z.enum(topics).default('list') }),
    },
    ({ topic }, ctx) =>
      request(ctx.mcpReq.signal, async (blood) => {
        const guide = requireSuccess(await invoke(blood, ['--json', 'guide', topic], ctx.mcpReq.signal));
        return topic === 'list'
          ? { topics: guide.topics }
          : z.object({ topic: z.string(), text: z.string() }).parse(guide);
      })
  );

  server.registerTool(
    'blood_lookup',
    {
      title: 'Look up a Blood symbol',
      description:
        'Fetch the signature and documentation for one qualified project or standard-library name such as std.sys.which.',
      inputSchema: z.strictObject({ symbol }),
    },
    ({ symbol: name }, ctx) =>
      request(ctx.mcpReq.signal, async (blood) => {
        if (!isPackage()) throw Error('Select a directory containing package.blood or workspace.blood.');
        const reply = requireSuccess(
          await invoke(blood, ['--json', 'show', '--sig', '--docs', name], ctx.mcpReq.signal)
        );
        const item = z
          .object({
            name: z.string(),
            sig: z.string(),
            file: z.string().optional(),
            doc: z.string().optional(),
          })
          .parse(reply);
        return {
          name: item.name,
          signature: item.sig,
          source: item.file,
          documentation: item.doc ?? '',
        };
      })
  );

  server.registerTool(
    'blood_check',
    {
      title: 'Check a Blood project',
      description:
        'Check types and ownership offline. Inspect ok and diagnostics. No source edits, tests, native builds or program execution.',
      inputSchema: noArgs,
    },
    (_, ctx) =>
      request(ctx.mcpReq.signal, async (blood, version) => {
        if (!isPackage()) throw Error('Select a directory containing package.blood or workspace.blood.');
        if (version !== PIN)
          throw Error('The diagnostic parser requires Blood ' + PIN + '. Found ' + version + '.');
        if (!existsSync(core))
          throw Error('Missing sense-core. Build the source or extract the complete BloodSense kit.');
        const { data, code } = await invoke(blood, ['--json', 'check', '--offline'], ctx.mcpReq.signal);
        if (!Array.isArray(data.diagnostics))
          throw Error(String(data.message ?? data.error ?? 'Missing compiler diagnostics.'));
        const { ok, diagnostics } = z
          .object({ ok: z.boolean(), diagnostics: z.array(z.string()) })
          .parse(data);
        if (!ok && diagnostics.length === 0)
          throw Error(String(data.message ?? 'Compiler refused the check without a diagnostic.'));
        const input = JSON.stringify({ ok: code === 0 && ok, diagnostics });
        if (Buffer.byteLength(input) > 4_000_000)
          throw Error('Too many diagnostics. Check a smaller package.');
        const raw = await invoke(core, [], ctx.mcpReq.signal, input);
        if (raw.code) throw Error('Native diagnostic parser stopped with exit ' + raw.code);
        const parsed = checkResult.parse(raw.data);
        if (parsed.ok !== (code === 0 && ok) || parsed.count !== diagnostics.length)
          throw Error('Inconsistent compiler report.');
        return { exitCode: code, ...parsed };
      })
  );
  return server;
}

serveStdio(createServer);
