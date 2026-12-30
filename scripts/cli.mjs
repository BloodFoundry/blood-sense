import { delimiter, isAbsolute, join } from 'node:path';
import { existsSync, realpathSync } from 'node:fs';

const win = process.platform === 'win32';
export function codex() {
  if (process.env.CODEX_BIN) {
    if (!isAbsolute(process.env.CODEX_BIN))
      throw Error('CODEX_BIN must be an absolute executable path.');
    return [realpathSync(process.env.CODEX_BIN)];
  }
  for (const path of (process.env.PATH ?? '').split(delimiter).filter(isAbsolute)) {
    const exe = join(path, win ? 'codex.exe' : 'codex');
    if (existsSync(exe)) return [exe];
    const script = join(path, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (win && existsSync(script)) return [process.execPath, script];
  }
  throw Error('Could not find Codex CLI. Install it, set CODEX_BIN to its executable, or use option 5.');
}
