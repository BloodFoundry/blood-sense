/** Run real Codex CLI MCP calls in a temporary configuration. No model turn. */
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import assert from 'node:assert/strict';

import { codex } from './cli.mjs';
const server = fileURLToPath(new URL('../dist/server.mjs', import.meta.url));
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'BloodSense Codex ')));
const project = join(tmp, 'demo');
const file = join(project, 'main.blood');
const env = { ...process.env, CODEX_HOME: join(tmp, 'settings') };
const opts = { cwd: project, env, windowsHide: true };
const args = [process.execPath, server, '--project', project];
if (process.env.BLOOD_BIN) args.push('--blood', resolve(process.env.BLOOD_BIN));
let child;
try {
  const [cli, ...pre] = codex();
  mkdirSync(env.CODEX_HOME);
  mkdirSync(project);
  writeFileSync(
    join(project, 'package.blood'),
    'Package { name: "sensor", version: "0.1.0", entry: "sensor.main" }\n'
  );
  const broken = 'namespace sensor\npub fn main() -> u8 { "oops" }\n';
  writeFileSync(file, broken);
  execFileSync(cli, [...pre, 'mcp', 'add', 'blood-sense', '--', ...args], { ...opts, timeout: 15_000 });
  child = spawn(cli, [...pre, 'app-server', '--stdio'], { ...opts, stdio: ['pipe', 'pipe', 'pipe'] });
  child.stderr.resume();
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = (msg) => child.stdin.write(JSON.stringify(msg) + '\n');
  let id = 0;
  async function call(method, params) {
    send({ id: ++id, method, params });
    const timeout = setTimeout(() => child.kill(), 45000);
    try {
      while (true) {
        const line = await lines.next();
        if (line.done) throw Error('Codex stopped or timed out during ' + method);
        const msg = JSON.parse(line.value);
        if (msg.id !== id || msg.method) continue;
        if (msg.error) throw Error(method + ' ' + msg.error.message);
        return msg.result;
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  const init = await call('initialize', {
    clientInfo: { name: 'blood_sense_smoke', title: 'BloodSense', version: '0.1.0' },
    capabilities: { experimentalApi: true },
  });
  send({ method: 'initialized' });
  console.log('Codex app server connected. ' + init.userAgent.split(' ')[0]);
  const { thread } = await call('thread/start', {
    cwd: project,
    ephemeral: true,
    approvalPolicy: 'never',
    sandbox: 'read-only',
    config: { project_doc_max_bytes: 0 },
  });
  const threadId = thread.id;
  const { data } = await call('mcpServerStatus/list', { threadId, serverName: 'blood-sense' });
  const entry = data.find((r) => r.name === 'blood-sense');
  assert.ok(
    entry && Object.keys(entry.tools).length === 4,
    entry?.toolsError ?? 'Expected four BloodSense tools'
  );
  console.log('Discovered through Codex  ' + Object.keys(entry.tools).join('  '));
  async function tool(name, params = {}) {
    const r = await call('mcpServer/tool/call', {
      threadId,
      server: 'blood-sense',
      tool: name,
      arguments: params,
    });
    if (r.isError) throw Error(r.content[0].text);
    return r.structuredContent ?? JSON.parse(r.content[0].text);
  }
  const info = await tool('blood_environment');
  assert.ok(info.versionMatches && info.manifest);
  console.log('Blood ' + info.compiler);
  assert.ok((await tool('blood_docs', { topic: 'ownership' })).text.length > 50);
  const { signature } = await tool('blood_lookup', { symbol: 'std.sys.which' });
  assert.match(signature, /std\.sys\.which/);
  console.log(signature);
  const bad = await tool('blood_check');
  assert.ok(
    !bad.ok &&
      bad.diagnostics.some(
        (d) =>
          d.code === 'type_mismatch' &&
          d.location?.line === 2 &&
          d.expected === 'u8' &&
          d.found === 'str'
      )
  );
  console.log('Detected a type mismatch on line 2. Applying fixture fix.');
  writeFileSync(file, broken.replace('"oops"', '0'));
  const good = await tool('blood_check');
  assert.ok(good.ok && good.count === 0);
  console.log('PASS  Codex received a clean check after the scripted edit.');
} catch (err) {
  console.error('Codex smoke test failed. ' + err.message.slice(0, 800));
  process.exitCode = 1;
} finally {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const done = once(child, 'exit');
    child.stdin.end();
    const timeout = setTimeout(() => child.kill(), 3000);
    await done;
    clearTimeout(timeout);
  }
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
