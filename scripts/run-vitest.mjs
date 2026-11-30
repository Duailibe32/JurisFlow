import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const vitestPkgPath = require.resolve('vitest/package.json');
const vitestBin = resolve(dirname(vitestPkgPath), 'vitest.mjs');

const args = process.argv.slice(2);
const result = spawnSync(electronBinary, [vitestBin, ...args], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
  },
});

if (result.error) {
  console.error('Falha ao executar Vitest via Electron runtime:', result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
