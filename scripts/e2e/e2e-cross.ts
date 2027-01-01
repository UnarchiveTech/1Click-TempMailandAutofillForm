/**
 * Builds Chrome and Firefox, then runs the shared suite in each with ExtKitJS's
 * parallel runner. `bun run test:e2e:cross`, or `... test:e2e:cross firefox`.
 *
 * Files that use the clipboard never run beside each other, and a failed file is
 * run again on its own. A file that passed is skipped while nothing in the
 * project has changed; `--full` runs everything, as CI does. At most four files
 * run at once (`EXTKIT_TEST_JOBS`).
 */
import { fileURLToPath } from 'node:url';
import { runTestFiles } from '../../extension/node_modules/extkitjs/dist/index.js';

const root = fileURLToPath(new URL('../../extension', import.meta.url));
const args = process.argv.slice(2);
const named = args.filter((arg) => arg !== '--full');
const browsers = named.length ? named : ['chrome', 'firefox'];

for (const browser of browsers) {
  const script = browser === 'chrome' ? 'build' : `build:${browser}`;
  const child = Bun.spawn([process.execPath, 'run', script], {
    cwd: root,
    stdio: ['inherit', 'inherit', 'inherit'],
  });
  const code = await child.exited;
  if (code !== 0) process.exit(code);
}

// `bun test` takes a path only with the `./`: these names do not end in `.test.ts`.
const files = [...new Bun.Glob('tests/cross-browser/*.cross.ts').scanSync(root)]
  // Longest first, going by size, so no slow file is left to run by itself at the end.
  .sort((a, b) => Bun.file(`${root}/${b}`).size - Bun.file(`${root}/${a}`).size)
  .map((file) => `./${file}`);
const serial: string[] = [];
for (const file of files)
  if (/clipboard/i.test(await Bun.file(`${root}/${file}`).text())) serial.push(file.slice(2));

const { code } = await runTestFiles({
  root,
  files,
  browsers,
  serial,
  retry: 1,
  // A browser that stops answering would otherwise hold the whole run.
  fileTimeoutMs: 10 * 60_000,
  // Waiting for a quiet machine made a full run three times as long, with no fewer failures.
  loadLimit: 0,
  skipUnchanged: !args.includes('--full') && !process.env.CI,
  fingerprintInclude: ['.output'],
});
process.exit(code);
