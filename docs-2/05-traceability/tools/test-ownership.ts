/** Documentation-only ownership reconciliation. Never imports or executes test/application code. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import type { RepositoryInventory, ReviewBindings } from './evidence-types.js';

const root = resolve(import.meta.dir, '../..');
const inventoryBytes = readFileSync(
  join(root, '05-traceability/evidence/repository-inventory.json')
);
const inventorySha256 = createHash('sha256').update(inventoryBytes).digest('hex');
const inventory: RepositoryInventory = JSON.parse(inventoryBytes.toString('utf8'));
const tests = inventory.files.filter((f: { path: string }) =>
  /^tests\/.*\.(test|e2e|live)\.ts$/.test(f.path)
);
const documents: Array<{ path: string; text: string }> = [];
for (const family of ['01-product', '02-interface', '03-architecture', '04-engineering']) {
  for (const name of readdirSync(join(root, family)).sort()) {
    const path = join(root, family, name);
    if (statSync(path).isFile() && name.endsWith('.md')) {
      documents.push({ path: `${family}/${name}`, text: readFileSync(path, 'utf8') });
    }
  }
}
const slug = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
function sectionAt(text: string, position: number) {
  const before = text.slice(0, position);
  const headings = [...before.matchAll(/^#{1,6}\s+(.+)$/gm)];
  return headings.length ? headings[headings.length - 1][1] : '';
}
function candidate(document: { path: string; text: string }, source: string) {
  const filename = basename(source);
  const stem = filename.replace(/\.(test|e2e|live)\.ts$/, '');
  let at = document.text.indexOf(source);
  let evidence: 'exact-source-path' | 'filename' | 'delimited-stem' = 'exact-source-path';
  if (at < 0) {
    at = document.text.indexOf(filename);
    evidence = 'filename';
  }
  if (at < 0) {
    const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hit = new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, 'u').exec(document.text);
    at = hit?.index ?? -1;
    evidence = 'delimited-stem';
  }
  if (at < 0) return null;
  const section = sectionAt(document.text, at);
  const lineStart = document.text.lastIndexOf('\n', at) + 1;
  const lineEnd = document.text.indexOf('\n', at);
  const excerpt = document.text.slice(lineStart, lineEnd < 0 ? undefined : lineEnd).trim();
  return {
    document: document.path,
    section,
    anchor: slug(section),
    evidence,
    line: document.text.slice(0, at).split('\n').length,
    excerpt,
  };
}
const ranks = { 'exact-source-path': 0, filename: 1, 'delimited-stem': 2 };
// These explicit, snapshot-pinned assignments retain complete assertion reviews.
// Lexical candidates remain discovery evidence and never select the primary.
const bindingData: ReviewBindings = JSON.parse(
  readFileSync(join(root, '05-traceability/evidence/test-review-bindings.json'), 'utf8')
);
if (bindingData.sourceInventorySha256?.toLowerCase() !== inventorySha256) {
  throw new Error(
    'Test review bindings target another inventory; reconcile source/review evidence before changing the fingerprint.'
  );
}
const reviewedOwners = new Map<string, { owner: string; sectionPrefix: string }>();
for (const group of bindingData.groups) {
  for (const source of group.sources) {
    if (reviewedOwners.has(source)) throw new Error(`Duplicate curated test source: ${source}`);
    if (!tests.some((file) => file.path === source))
      throw new Error(`Unindexed curated test source: ${source}`);
    reviewedOwners.set(source, group);
  }
}
const rows = tests.map((file: { path: string; sha256: string }) => {
  const candidates = documents
    .map((d) => candidate(d, file.path))
    .filter((value): value is NonNullable<typeof value> => value !== null)
    .sort((a, b) => ranks[a.evidence] - ranks[b.evidence] || a.document.localeCompare(b.document));
  const binding = reviewedOwners.get(file.path);
  if (!binding) throw new Error(`Test assertion ownership requires review: ${file.path}`);
  const document = documents.find((d) => d.path === binding.owner);
  if (!document) throw new Error(`Missing curated owner: ${binding.owner}`);
  const heading = [...document.text.matchAll(/^#{1,6}\s+(.+)$/gm)].find((m) =>
    m[1].startsWith(binding.sectionPrefix)
  );
  if (!heading)
    throw new Error(`Missing curated section: ${binding.owner}/${binding.sectionPrefix}`);
  const selected = {
    document: document.path,
    section: heading[1],
    anchor: slug(heading[1]),
    evidence: 'curated-assertion-owner',
    line: document.text.slice(0, heading.index).split('\n').length,
    excerpt: bindingData.qualification,
  };
  return {
    id: `TESTOWN-${createHash('sha256').update(file.path).digest('hex').slice(0, 8).toUpperCase()}`,
    source: file.path,
    sourceSha256: file.sha256,
    status: 'ASSERTION-SOURCE-REVIEW-RECORDED; CONSULT-AUTHORED-CONTRACT-AND-LIMITS',
    primary: selected,
    candidates,
  };
});
const report = {
  qualification: bindingData.qualification,
  sourceInventoryCapturedAt: inventory.capturedAt,
  sourceInventorySha256: inventorySha256,
  counts: {
    testFiles: rows.length,
    located: rows.filter((r) => r.primary).length,
    unresolved: rows.filter((r) => !r.primary).length,
    curated: rows.filter((r) => r.primary?.evidence === 'curated-assertion-owner').length,
    exactPath: rows.filter((r) => r.primary?.evidence === 'exact-source-path').length,
    filename: rows.filter((r) => r.primary?.evidence === 'filename').length,
    stem: rows.filter((r) => r.primary?.evidence === 'delimited-stem').length,
  },
  rows,
};
writeFileSync(
  join(root, '05-traceability/evidence/test-semantic-ownership.json'),
  `${JSON.stringify(report, null, 2)}\n`
);
const md = [
  '# Test assertion ownership reconciliation',
  '',
  'This index includes every discovered unit, integration, browser, engine and live-test file. Snapshot-pinned curated bindings identify the actual authored assertion review. It does **not** infer a passing execution, independent branch proof or sufficient regression coverage from ownership.',
  '',
  'The JSON counterpart retains every textual discovery candidate, source hash, evidence kind, section and excerpt. Candidates are informational; they never choose the primary. An explicit Testing Specification assertion table can own a complete file, while a specific chapter may refine it. Shared basenames remain separate full paths. A missing binding or different inventory fails generation rather than silently inheriting a filename match.',
  '',
  `[Curated bindings](evidence/test-review-bindings.json) target inventory SHA-256 ${inventorySha256}. Existing unchanged complete reviews are retained, not described as fresh rereads. Current source drift is checked separately.`,
  '',
  `[Machine-readable candidates](evidence/test-semantic-ownership.json). Inventory: ${rows.length} test files; ${report.counts.located} located; ${report.counts.unresolved} unresolved; ${report.counts.curated} curated assertion-owner, ${report.counts.exactPath} exact-path, ${report.counts.filename} filename, ${report.counts.stem} stem primaries. Curated bindings override broad lists/generic mentions; all candidates remain in JSON. These categories measure traceability, not behavioral completeness.`,
  '',
  '| ID | Full source evidence | Located authored section | Reference strength |',
  '|---|---|---|---|',
];
for (const row of rows) {
  const p = row.primary;
  const href = p ? `../${p.document}${p.anchor ? `#${p.anchor}` : ''}` : '';
  md.push(
    `| ${row.id} | \`${row.source}\` | ${p ? `[${p.section.replaceAll('|', '\\|')}](${href})` : 'UNRESOLVED'} | ${p?.evidence ?? 'none'} |`
  );
}
md.push(
  '',
  'No source/test file was imported, compiled or executed to produce this index. The index writes only its Markdown/JSON outputs inside docs-2. Use the semantic coverage ledger and actual owner contracts for review scope; do not convert this reference count into a claim of universal reconstruction fidelity.',
  ''
);
writeFileSync(join(root, '05-traceability/Test-Semantic-Ownership.md'), md.join('\n'));
console.log(JSON.stringify(report.counts, null, 2));
