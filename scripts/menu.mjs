import { codex } from './cli.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { stdin, stdout } from 'node:process';

const win = process.platform === 'win32';
const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
const server = join(dist, 'server.mjs');
const demo = join(dist, 'demo.mjs');
const interactive = stdout.isTTY && stdin.isTTY;
const color = interactive && process.env.NO_COLOR === undefined && process.env.TERM !== 'dumb';
const paint = (code, s) => (color ? '\x1b[' + code + 'm' + s + '\x1b[0m' : s);
const red = (s) => paint('1;91', s);
const art = [
  '   ▄█▄      ████▄ █     ▄███▄ ▄███▄ ████▄  █████ ▄███▄ █   █ █▄  █ ████▄ ████▄ █   █',
  ' ▄██▀██▄    █  ▄▀ █     █   █ █   █ █   █  █     █   █ █   █ █▀▄ █ █   █ █   █ ▀▄ ▄▀',
  '██▀▀ ▀▀██   █▀▀▀▄ █     █   █ █   █ █   █  ████  █   █ █   █ █ █ █ █   █ ████▀  ▀█▀ ',
  '████ ████   █▄▄▄█ █▄▄▄▄ █▄▄▄█ █▄▄▄█ █▄▄▄█  █     █▄▄▄█ █▄▄▄█ █  ██ █▄▄▄█ █ ▀▄    █  ',
  ' ▀█████▀    ▀▀▀▀  ▀▀▀▀▀  ▀▀▀   ▀▀▀  ▀▀▀▀   ▀      ▀▀▀   ▀▀▀  ▀   ▀ ▀▀▀▀  ▀   ▀   ▀  ',
];
const options = [
  'Exit',
  'Check Blood and BloodSense',
  'Run the temporary repair demo',
  'Check a Blood project',
  'Connect a project to Codex',
  'Show MCP client configuration',
  'Test Codex in a temporary profile',
];
function menu() {
  if (color) stdout.write('\x1b[2J\x1b[H');
  if (color && stdout.columns >= 88) {
    for (const row of art) console.log('  ' + red(row.slice(0, 41)) + paint('1;97', row.slice(41)));
  } else console.log('\n  ' + red('BLOODFOUNDRY'));
  console.log(
    '\n  ' +
      paint('1;97', 'BloodSense  0.1.0') +
      '    /    ' +
      (win ? 'Windows' : 'Linux') +
      ' x64    /    Blood 0.0.28'
  );
  console.log(red('  ---------------------------------------------------------') + '\n');
  for (const n of [1, 2, 3, 4, 5, 6, 0]) console.log('   ' + red('[' + n + ']') + '  ' + options[n]);
}
if (Number(process.versions.node.split('.')[0]) < 22) {
  console.error('Install Node.js 22 or newer at https://nodejs.org/ then reopen BloodSense.');
  process.exit(1);
}
if (![server, demo, join(dist, win ? 'sense-core.exe' : 'sense-core')].every(existsSync)) {
  console.error(
    'Missing the built kit. Extract the full Windows or Linux release from\nhttps://github.com/BloodFoundry/blood-sense/releases\nSource builds use npm ci followed by npm run build in the project folder.'
  );
  process.exit(1);
}
const rl = createInterface({ input: stdin, output: stdout, crlfDelay: Infinity });
const reader = rl[Symbol.asyncIterator]();
async function ask(s) {
  stdout.write('\n  ' + s + ' ');
  const next = await reader.next();
  if (!interactive) console.log();
  return next.done ? null : next.value.trim();
}
function run(file, args) {
  const result = spawnSync(file, args, { stdio: 'inherit', cwd: root, windowsHide: true });
  if (result.error) throw result.error;
  return result.status === 0;
}
async function projectPath() {
  const entry = await ask('Trusted Blood project folder (Enter cancels)');
  if (!entry) return;
  const project = realpathSync(resolve(entry.replace(/^"(.*)"$/, '$1')));
  if (
    !['package.blood', 'workspace.blood'].some(
      (f) => existsSync(join(project, f)) && statSync(join(project, f)).isFile()
    )
  ) {
    throw Error('Select the directory containing package.blood or workspace.blood.');
  }
  return project;
}
async function choose(n) {
  if (n === '1') return run(process.execPath, [demo, 'environment', root]);
  if (n === '2') return run(process.execPath, [demo]);
  if (n === '6') return run(process.execPath, [join(root, 'scripts', 'codex-smoke.mjs')]);
  if (!['3', '4', '5'].includes(n)) return console.log('  Select a number from 0 to 6.');
  const project = await projectPath();
  if (!project) return;
  if (n === '3') return run(process.execPath, [demo, 'check', project]);
  const args = [server, '--project', project];
  for (const [key, flag] of [
    ['BLOOD_BIN', '--blood'],
    ['BLOOD_DOCTOR_BIN', '--doctor'],
  ]) {
    if (process.env[key]) args.push(flag, realpathSync(process.env[key]));
  }
  console.log(
    JSON.stringify({ mcpServers: { 'blood-sense': { command: process.execPath, args } } }, null, 2)
  );
  if (n === '5') return;
  const [cli, ...pre] = codex();
  const list = spawnSync(cli, [...pre, 'mcp', 'list', '--json'], {
    encoding: 'utf8',
    cwd: root,
    timeout: 15000,
    windowsHide: true,
  });
  if (list.status !== 0) throw Error('Could not read Codex MCP registrations. No changes made.');
  if (JSON.parse(list.stdout).some((s) => s.name === 'blood-sense')) {
    return console.log(
      '  BloodSense is already registered. To switch projects, review it with\n  codex mcp get blood-sense\n  Remove it with codex mcp remove blood-sense before adding a replacement.'
    );
  }
  console.log(
    '  This registers the selected folder in your user-wide Codex configuration.\n  Other sessions can request diagnostics from that folder. Keep the kit in place.'
  );
  if (!/^y(es)?$/i.test((await ask('Add blood-sense to Codex? [y/N]')) ?? ''))
    return console.log('  Cancelled. No configuration changed.');
  if (run(cli, [...pre, 'mcp', 'add', 'blood-sense', '--', process.execPath, ...args]))
    console.log('  Registered. Start a fresh Codex session in the selected folder.');
  else console.log('  Registration failed. Review the Codex message above.');
}
try {
  while (true) {
    menu();
    const n = await ask('Select a number [0-6]');
    if (n === null || n === '0') break;
    try {
      await choose(n);
    } catch (err) {
      console.error(red('  Stopped. ') + err.message);
    }
    if (interactive && (await ask('Press Enter for the menu.')) === null) break;
  }
} finally {
  rl.close();
}
