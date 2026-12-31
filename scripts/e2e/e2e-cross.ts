/**
 * Builds Chrome and Firefox, then runs the shared suite once in each.
 * `bun run test:e2e:cross`, or `bun run test:e2e:cross firefox` for one.
 */
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../../extension', import.meta.url));
const browsers = process.argv[2] ? [process.argv[2]] : ['chrome', 'firefox'];

async function run(args: string[], env: Record<string, string> = {}): Promise<number> {
  const child = Bun.spawn([process.execPath, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  return child.exited;
}

let failed = 0;
for (const browser of browsers) {
  const built = await run(['run', browser === 'chrome' ? 'build' : `build:${browser}`]);
  if (built !== 0) process.exit(built);
  const files = [...new Bun.Glob('tests/cross-browser/*.cross.ts').scanSync(cwd)].map(
    (file) => `./${file}`
  );
  const tested = await run(['test', ...files], { E2E_BROWSER: browser });
  failed ||= tested;
}
process.exit(failed);
