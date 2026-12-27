import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const source = '../docs/content';
const destination = '../docs/.generated/content';
await mkdir(destination, { recursive: true });
const sourceFiles = await readdir(source);
for (const name of await readdir(destination)) {
  if (/\.mdx?$/.test(name) && !sourceFiles.includes(name)) await unlink(join(destination, name));
}
for (const name of sourceFiles) {
  if (!/\.mdx?$/.test(name)) continue;
  const content = await readFile(join(source, name), 'utf8');
  const heading = content.match(/^#\s+(.+)$/m)?.[1] || name.replace(/\.mdx?$/, '');
  const withMetadata = content.startsWith('---\n')
    ? content
    : `---\ntitle: ${JSON.stringify(heading)}\n---\n\n${content}`;
  await writeFile(join(destination, name), withMetadata);
}

// Run from docs/, where astro is installed.
const build = spawn(process.execPath, ['x', '--no-install', 'astro', 'build'], {
  cwd: '../docs',
  stdio: 'inherit',
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
});
build.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
build.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
