/** Documentation-only link/schema/evidence checks; writes docs-2 only. */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { listRepoFiles } from '../../../scripts/source-files.js';
import type {
  Diagnostic,
  IndexedFile,
  RepositoryInventory,
  SourceDrift,
} from './evidence-types.js';

const root = resolve(import.meta.dir, '../..');
const repository = dirname(root);
const files: string[] = [];
function collect(directory: string) {
  for (const name of readdirSync(directory)) {
    const file = join(directory, name);
    if (statSync(file).isDirectory()) collect(file);
    else files.push(file);
  }
}
collect(root);
const failures: Diagnostic[] = [];
const checkedLinks: Array<{ path: string; href: string; exists: boolean; fragmentValid: boolean }> =
  [];
function anchor(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}
const anchors = new Map<string, Set<string>>();
for (const file of files.filter((file) => extname(file) === '.md')) {
  const text = readFileSync(file, 'utf8');
  anchors.set(
    file,
    new Set([...text.matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) => anchor(match[1])))
  );
}
for (const file of files) {
  const path = relative(root, file).replaceAll('\\', '/');
  if (extname(file) === '.json') {
    try {
      JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      failures.push({ kind: 'json', path, error: String(error) });
    }
  }
  if (extname(file) !== '.md') continue;
  const text = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  for (const match of text.matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
    const href = match[1].trim().replace(/^<|>$/g, '');
    if (/^(?:https?:|mailto:|data:|app:)/i.test(href)) continue;
    const [targetName, fragment] = href.split('#');
    const target = targetName ? resolve(dirname(file), decodeURIComponent(targetName)) : file;
    const exists = existsSync(target);
    const targetAnchors = anchors.get(target);
    const fragmentValid =
      !fragment || !targetAnchors || targetAnchors.has(decodeURIComponent(fragment));
    const record = { path, href, exists, fragmentValid };
    checkedLinks.push(record);
    if (!exists || !fragmentValid) failures.push({ kind: 'link', ...record });
    if (target !== root && !target.startsWith(`${root}\\`) && !target.startsWith(`${root}/`))
      failures.push({ kind: 'external-local-dependency', path, href });
  }
}
const baseline: RepositoryInventory = JSON.parse(
  readFileSync(join(root, '05-traceability/evidence/outside-docs-2-baseline.json'), 'utf8')
);
const drift: SourceDrift[] = [];
const inventory: RepositoryInventory | IndexedFile[] = JSON.parse(
  readFileSync(join(root, '05-traceability/evidence/repository-inventory.json'), 'utf8')
);
const inventoryFiles = Array.isArray(inventory) ? inventory : inventory.files;
const snapshotDrift: SourceDrift[] = [];
const currentPaths = listRepoFiles().filter((path) => !path.startsWith('docs-2/'));
const indexedPaths = new Set(inventoryFiles.map((item) => item.path));
for (const item of inventoryFiles) {
  const file = join(repository, item.path);
  if (!existsSync(file)) {
    snapshotDrift.push({ path: item.path, change: 'missing-since-inventory' });
    continue;
  }
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (hash !== item.sha256)
    snapshotDrift.push({ path: item.path, change: 'changed-since-inventory' });
}
for (const path of currentPaths)
  if (!indexedPaths.has(path)) snapshotDrift.push({ path, change: 'added-since-inventory' });
const originalPaths = new Set(baseline.files.map((item) => item.path));
for (const item of baseline.files) {
  const file = join(repository, item.path);
  if (!existsSync(file)) {
    drift.push({ path: item.path, change: 'missing-since-baseline' });
    continue;
  }
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (hash !== item.sha256)
    drift.push({
      path: item.path,
      change: 'changed-since-baseline',
      initialHash: item.sha256,
      currentHash: hash,
    });
}
for (const path of currentPaths) {
  if (!originalPaths.has(path)) drift.push({ path, change: 'added-since-baseline' });
}
const controls: { rows: Array<{ path: string }> } = JSON.parse(
  readFileSync(join(root, '05-traceability/evidence/ui-controls.json'), 'utf8')
);
const components: Array<{ path: string }> = JSON.parse(
  readFileSync(join(root, '05-traceability/evidence/component-contracts.json'), 'utf8')
);
const evidenceReferences = [
  ...components.map((item) => item.path),
  ...controls.rows.map((item) => item.path),
];
for (const path of new Set(evidenceReferences))
  if (!existsSync(join(repository, path))) failures.push({ kind: 'source-missing', path });
const report = {
  inspectedAt: new Date().toISOString(),
  counts: {
    files: files.length,
    markdown: files.filter((file) => extname(file) === '.md').length,
    json: files.filter((file) => extname(file) === '.json').length,
    links: checkedLinks.length,
    components: components.length,
    controls: controls.rows.length,
  },
  failures,
  snapshotDrift,
  outsideDocs2Drift: drift,
  qualification:
    'Checks documentation links/JSON/source hashes only. No application build/test, external service verification, visual verification or blind reconstruction was performed. Drift attribution is not inferred; do not restore shared changes.',
};
writeFileSync(
  join(root, '05-traceability/evidence/document-validation.json'),
  `${JSON.stringify(report, null, 2)}\n`
);
console.log(JSON.stringify(report, null, 2));
