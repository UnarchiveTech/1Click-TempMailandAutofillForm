import { cp, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { previousSiteSlugs, siteSlug } from '../lib/site-path';

const root = resolve(import.meta.dir, '../../extension');
const source = join(root, '..', 'docs', 'dist');
const output = join(root, '.output', 'docs-deploy');
const current = siteSlug();
const previous = previousSiteSlugs(current);
await mkdir(join(output, current), { recursive: true });
await cp(source, join(output, current), { recursive: true });
await writeFile(join(output, '.nojekyll'), '');
// Branch-based GitHub Pages expects the domain at the root, outside the app slug.
await writeFile(join(output, 'CNAME'), 'docs.unarchive.tech\n');

// GitHub Pages has no wildcard redirect rules. Publish a redirect for each
// generated documentation page at every retired slug, plus the stable root.
const pages = [''];
for (const entry of await readdir(source, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  try {
    if ((await stat(join(source, entry.name, 'index.html'))).isFile()) pages.push(entry.name);
  } catch {
    // Asset directories do not have a documentation index.
  }
}
async function redirect(directory: string, target: string) {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${target}"><title>1Click documentation</title></head><body><a href="${target}">1Click documentation</a></body></html>`
  );
}
await redirect(output, `/${current}/`);
for (const old of previous) {
  for (const page of pages) {
    await redirect(join(output, old, page), `/${current}/${page ? `${page}/` : ''}`);
  }
}
