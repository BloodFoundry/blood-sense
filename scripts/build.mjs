import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
mkdirSync('dist', { recursive: true });
if (!process.argv.includes('--bridge-only')) {
  const target = process.platform === 'win32' ? 'dist/sense-core.exe' : 'dist/sense-core';
  execFileSync(process.env.BLOOD_BIN || 'blood', ['build', '--offline', '-o', target], {
    stdio: 'inherit',
    env: { ...process.env, BLOOD_CPU: 'generic', BLOOD_OFFLINE: '1' },
  });
}
const bundle = await build({
  metafile: true,
  entryPoints: ['src/server.ts', 'scripts/demo.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: 'dist',
  entryNames: '[name]',
  outExtension: { '.js': '.mjs' },
  target: 'node22',
  banner: {
    js: "import {createRequire as __createRequire} from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  minify: true,
  legalComments: 'eof',
});

// Retain the license of every third-party module used by either entry point.
const packages = new Set();
for (const path of Object.keys(bundle.metafile.inputs)) {
  const found = path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (found) packages.add(found[1]);
}
const notices = [];
for (const root of [...packages].sort()) {
  const pkg = JSON.parse(readFileSync(root + '/package.json', 'utf8'));
  const license = readdirSync(root).find((x) => /^licen[cs]e(\.(txt|md))?$/i.test(x));
  if (!license) throw Error('Missing license for ' + pkg.name);
  notices.push(
    pkg.name + ' ' + pkg.version + '\n\n' + readFileSync(root + '/' + license, 'utf8').trim()
  );
}
writeFileSync('dist/THIRD-PARTY-NOTICES.txt', notices.join('\n\n--------\n\n') + '\n');
