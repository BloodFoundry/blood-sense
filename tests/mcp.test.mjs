import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

async function connect(t, project, ...args) {
  const client = new Client({ name: 'integration-test', version: '0.1.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('dist/server.mjs'), '--project', project, ...args],
      env: { ...process.env },
      stderr: 'inherit',
    })
  );
  t.after(() => client.close());
  return (name, params = {}) => client.callTool({ name, arguments: params });
}

test('kit demo verifies both sides of the edit', () => {
  const out = execFileSync(process.execPath, ['dist/demo.mjs'], { encoding: 'utf8', timeout: 90000 });
  assert.match(out, /expected u8, found str/);
  assert.match(out, /PASS  Rechecked/);
});

test('compiler integration', async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'BloodSense suite ')));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 4 }));
  const call = await connect(t, root);
  await t.test('a non-package supports guide discovery and refuses project actions', async () => {
    const env = (await call('blood_environment')).structuredContent;
    assert.equal(env.manifest, false);
    assert.equal(env.project, root);
    assert.ok((await call('blood_docs')).structuredContent.topics.some((x) => x.id === 'effects'));
    for (const name of ['blood_check', 'blood_lookup']) {
      const result = await call(name, name === 'blood_check' ? {} : { symbol: 'std.sys.which' });
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /package\.blood/);
    }
  });
  const program = 'namespace sample\npub fn main() -> u8 { 0 }\n';
  writeFileSync(
    join(root, 'package.blood'),
    'Package { name: "sample", version: "0.1.0", entry: "sample.main" }\n'
  );
  writeFileSync(join(root, 'main.blood'), program);
  await t.test(
    'parallel calls return individually structured results and leave source intact',
    async () => {
      const [a, b, c] = await Promise.all([
        call('blood_check'),
        call('blood_lookup', { symbol: 'sample.main' }),
        call('blood_docs', { topic: 'effects' }),
      ]);
      assert.equal(a.structuredContent.ok, true);
      assert.equal(b.structuredContent.signature, 'pub fn sample.main() -> u8');
      assert.equal(c.structuredContent.topic, 'effects');
      assert.equal(readFileSync(join(root, 'main.blood'), 'utf8'), program);
    }
  );
  await t.test('invalid arguments never become compiler operations', async () => {
    for (const [name, params] of [
      ['blood_lookup', { symbol: '--help' }],
      ['blood_lookup', { symbol: '../file' }],
      ['blood_docs', { topic: 'private' }],
      ['blood_check', { project: '/' }],
    ]) {
      const r = await call(name, params).catch((err) => ({
        isError: true,
        content: [{ text: err.message }],
      }));
      assert.ok(
        r.isError && /invalid|schema|unexpected|unrecognized|input/i.test(r.content[0].text),
        JSON.stringify(r).slice(0, 220)
      );
    }
  });
  await t.test('a missing definition is a tool error', async () => {
    const result = await call('blood_lookup', { symbol: 'sample.nonexistent' });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /nonexistent/);
  });
  await t.test('missing executable cannot be confused with a successful check', async (t) => {
    const missing = await connect(t, root, '--blood', join(root, 'missing.exe'));
    const result = await missing('blood_check');
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /ENOENT|not found/i);
  });
  if (process.env.BLOOD_DOCTOR_BIN)
    await t.test('an explicit Blood Doctor binary supplies quick checks', async (t) => {
      const withDoctor = await connect(t, root, '--doctor', process.env.BLOOD_DOCTOR_BIN);
      const result = await withDoctor('blood_environment');
      assert.ok(result.structuredContent.doctor.report.checks.some((x) => x.id === 'blood'));
    });
});
