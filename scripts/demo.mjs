import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const server = fileURLToPath(new URL('../dist/server.mjs', import.meta.url));
const mode = process.argv[2] ?? 'demo';
const demo = mode === 'demo';
const root = demo ? mkdtempSync(join(tmpdir(), 'BloodSense demo ')) : (process.argv[3] ?? process.cwd());
const source = join(root, 'main.blood');
const broken = 'namespace sensor\npub fn main() -> u8 { "oops" }\n';
const client = new Client({ name: 'blood-sense-demo', version: '0.1.0' });
async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) throw Error(result.content[0].text);
  return result.structuredContent;
}
try {
  if (demo)
    writeFileSync(
      join(root, 'package.blood'),
      'Package { name: "sensor", version: "0.1.0", entry: "sensor.main" }\n'
    );
  if (demo) writeFileSync(source, broken);
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        server,
        '--project',
        root,
        ...(process.env.BLOOD_DOCTOR_BIN ? ['--doctor', process.env.BLOOD_DOCTOR_BIN] : []),
      ],
      env: { ...process.env },
      stderr: 'inherit',
    })
  );
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((x) => x.name).sort(), [
    'blood_check',
    'blood_docs',
    'blood_environment',
    'blood_lookup',
  ]);
  const env = await call('blood_environment');
  console.log('Connected to BloodSense  /  Blood ' + env.compiler + '  /  ' + tools.length + ' tools');
  if (!demo) {
    console.log('Compiler  ' + env.blood);
    console.log('Project   ' + env.project);
    console.log('Parser    ' + (env.core ? 'found' : 'missing'));
    if (env.doctor)
      console.log(
        'Doctor    ' + env.doctor.report.passed + ' passed, ' + env.doctor.report.failed + ' failed'
      );
    if (!env.versionMatches || !env.core) throw Error('Expected the full kit and Blood 0.0.28.');
    if (mode === 'check') {
      const report = await call('blood_check');
      for (const issue of report.diagnostics) console.log('\n' + issue.raw + '\n' + issue.suggestion);
      console.log(
        (report.ok ? 'PASS  ' : 'FAIL  ') +
          report.count +
          ' diagnostics, ' +
          report.omitted +
          ' omitted.'
      );
      if (!report.ok) process.exitCode = 1;
    }
  } else {
    assert.ok(env.manifest && env.core && env.versionMatches, 'Expected the full kit and Blood 0.0.28');
    const guide = await call('blood_docs', { topic: 'ownership' });
    assert.ok(guide.text.length > 50);
    console.log('Read the ownership guide from the installed compiler.');
    const item = await call('blood_lookup', { symbol: 'std.sys.which' });
    assert.ok(item.signature.includes('which'));
    console.log('Lookup  ' + item.signature);
    const result = await call('blood_check');
    assert.equal(result.ok, false);
    const issue = result.diagnostics.find((d) => d.code === 'type_mismatch');
    assert.ok(
      issue && issue.location?.line === 2 && issue.expected === 'u8' && issue.found === 'str',
      JSON.stringify(result)
    );
    console.log('Detected  main.blood:2:' + issue.location.column + '  expected u8, found str');
    assert.equal(readFileSync(source, 'utf8'), broken);
    // The client edits its own disposable fixture only. MCP has no source-writing tool.
    writeFileSync(source, broken.replace('"oops"', '0'));
    console.log('Demo client changed "oops" to 0 in the temporary file.');
    const fixed = await call('blood_check');
    assert.ok(fixed.ok && fixed.count === 0 && fixed.exitCode === 0);
    console.log('PASS  Rechecked with Blood. No diagnostics.');
  }
} catch (err) {
  console.error('BloodSense stopped. ' + err.message.slice(0, 1200));
  process.exitCode = 1;
} finally {
  await client.close().catch(() => {});
  if (demo) rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
