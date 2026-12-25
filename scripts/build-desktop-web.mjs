import { spawnSync } from 'node:child_process';

const result = spawnSync('npx', ['vite', 'build'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, ELECTRON_BUILD: '1' },
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
