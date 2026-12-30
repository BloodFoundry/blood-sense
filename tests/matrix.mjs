// Reproducible regression suite for diagnostics, not an AI performance score.
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { groups, program } from './fixtures.mjs';
import assert from 'node:assert/strict';

const root = mkdtempSync(join(tmpdir(), 'BloodSense corpus '));
const client = new Client({ name: 'blood-sense-matrix', version: '0.1.0' });
let count = 0,
  passed = 0;
try {
  writeFileSync(
    join(root, 'package.blood'),
    'Package { name: "sensor", version: "0.1.0", entry: "sensor.main" }\n'
  );
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('dist/server.mjs'), '--project', root],
      env: { ...process.env },
      stderr: 'inherit',
    })
  );
  for (const [group, rows] of Object.entries(groups)) {
    for (const pair of rows) {
      count++;
      let match = true;
      for (const [i, line] of pair.entries()) {
        writeFileSync(join(root, 'main.blood'), program(line));
        const r = await client.callTool({ name: 'blood_check', arguments: {} });
        const result = r.structuredContent;
        if (
          r.isError ||
          (i === 0
            ? !(result.ok === false && result.count > 0 && result.diagnostics[0]?.raw)
            : !(result.ok === true && result.count === 0))
        ) {
          console.error(
            count,
            line,
            r.isError
              ? r.content[0].text.slice(0, 200)
              : (result.diagnostics[0]?.message ?? 'Unexpected success')
          );
          match = false;
        }
      }
      if (match) passed++;
    }
    console.log(group + '  ' + passed + '/' + count + ' cumulative');
  }
  assert.equal(count, 50);
  assert.equal(passed, count);
  console.log('PASS  50 rejected programs, 50 clean controls.');
} finally {
  await client.close().catch(() => {});
  rmSync(root, { recursive: true, force: true, maxRetries: 4 });
}
