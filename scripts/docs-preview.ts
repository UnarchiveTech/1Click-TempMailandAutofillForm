import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serveStatic } from './serve-static';

const procEnv = { ...process.env, DOCS_BASE_PATH: '/' };

// Build with local base path so /styles.css + /screenshots/* resolve at http://localhost:3000/
// No `shell: true` - that breaks on Windows/Bun (tries to spawn cmd.exe via uv_spawn).
const build = spawn('bun', ['run', 'docs:build'], {
  stdio: 'inherit',
  env: procEnv,
});

build.on('close', (code) => {
  if (code !== 0) process.exit(code ?? 1);

  const dist = resolve(import.meta.dir, '../docs-site/dist');
  if (!existsSync(dist)) {
    console.error('docs-site/dist not found after build');
    process.exit(1);
  }

  // Served in-process on loopback: no package is downloaded to preview docs.
  serveStatic(dist, 3000);

  console.log('\n✔ Docs built for local preview (DOCS_BASE_PATH=/)');
  console.log('  Serving docs-site/dist at http://localhost:3000/');
  console.log('  (run `bun run docs:build` to restore the configured production base)\n');
});
