import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';

const outDir = path.resolve('node_modules/.cache/sleep-swatter-tests');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const entries = fs
  .readdirSync('tests')
  .filter((f) => f.endsWith('.test.ts'))
  .map((f) => path.join('tests', f));

await build({
  entryPoints: entries,
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: outDir,
  outExtension: { '.js': '.mjs' },
  logLevel: 'silent',
});

const outFiles = fs.readdirSync(outDir).filter((f) => f.endsWith('.mjs')).map((f) => path.join(outDir, f));
const result = spawnSync(process.execPath, ['--test', ...outFiles], { stdio: 'inherit' });
process.exit(result.status ?? 1);
