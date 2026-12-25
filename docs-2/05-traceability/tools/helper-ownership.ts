/** Documentation-only helper reference audit. Does not load application modules. */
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
const documents: Array<{ path: string; text: string }> = [];
for (const family of ['01-product', '02-interface', '03-architecture', '04-engineering']) {
  for (const name of readdirSync(join(root, family)).sort()) {
    const file = join(root, family, name);
    if (statSync(file).isFile() && name.endsWith('.md'))
      documents.push({ path: `${family}/${name}`, text: readFileSync(file, 'utf8') });
  }
}
const slug = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
const genericStems = new Set(['index', 'types', 'global', 'styles']);
function find(document: { path: string; text: string }, source: string) {
  const filename = basename(source);
  const stem = filename.replace(/\.(?:ts|js|css|html|jsonc)$/, '');
  let at = document.text.indexOf(source);
  let evidence = 'exact-source-path';
  if (at < 0) {
    at = document.text.indexOf(filename);
    evidence = 'filename';
  }
  if (at < 0 && !genericStems.has(stem) && stem.length > 3) {
    const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    at = new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, 'u').exec(document.text)?.index ?? -1;
    evidence = 'delimited-stem';
  }
  if (at < 0) return null;
  const headings = [...document.text.slice(0, at).matchAll(/^#{1,6}\s+(.+)$/gm)];
  const section = headings.at(-1)?.[1] ?? '';
  const start = document.text.lastIndexOf('\n', at) + 1;
  const end = document.text.indexOf('\n', at);
  return {
    document: document.path,
    section,
    anchor: slug(section),
    evidence,
    line: document.text.slice(0, at).split('\n').length,
    excerpt: document.text.slice(start, end < 0 ? undefined : end).trim(),
  };
}
const rank: Record<string, number> = { 'exact-source-path': 0, filename: 1, 'delimited-stem': 2 };
const bindingData: ReviewBindings = JSON.parse(
  readFileSync(join(root, '05-traceability/evidence/helper-review-bindings.json'), 'utf8')
);
if (
  typeof bindingData.sourceInventorySha256 !== 'string' ||
  bindingData.sourceInventorySha256.toLowerCase() !== inventorySha256
) {
  throw new Error(
    'Helper review bindings target a different source inventory. Reconcile source/review evidence before updating the binding fingerprint; do not silently inherit semantic review across a refreshed inventory.'
  );
}
const bindings = new Map<string, { owner: string; sectionPrefix: string }>();
for (const group of bindingData.groups) {
  for (const source of group.sources) {
    if (bindings.has(source)) throw new Error(`Duplicate curated helper binding: ${source}`);
    if (!inventory.files.some((f) => f.path === source))
      throw new Error(`Unindexed curated helper binding: ${source}`);
    bindings.set(source, group);
  }
}
const rows = inventory.files
  .filter((f) => /^src\/.*\.(ts|js|css|html|jsonc)$/.test(f.path))
  .map((f) => {
    const candidates = documents
      .map((d) => find(d, f.path))
      .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
      .sort((a, b) => rank[a.evidence] - rank[b.evidence] || a.document.localeCompare(b.document));
    const binding = bindings.get(f.path);
    let primary: NonNullable<ReturnType<typeof find>> | null = candidates[0] ?? null;
    if (binding) {
      const owner = documents.find((d) => d.path === binding.owner);
      if (!owner) throw new Error(`Missing curated helper owner: ${binding.owner}`);
      const heading = [...owner.text.matchAll(/^#{1,6}\s+(.+)$/gm)].find((m) =>
        m[1].startsWith(binding.sectionPrefix)
      );
      if (!heading)
        throw new Error(
          `Missing curated helper section: ${binding.owner}/${binding.sectionPrefix}`
        );
      primary = {
        document: owner.path,
        section: heading[1],
        anchor: slug(heading[1]),
        evidence: 'curated-reviewed-module',
        line: owner.text.slice(0, heading.index).split('\n').length,
        excerpt: bindingData.qualification,
      };
    }
    return {
      source: f.path,
      sourceSha256: f.sha256,
      primary,
      candidates,
      moduleReviewDisposition: binding
        ? 'COMPLETE-MODULE-SOURCE-REVIEW; AUTHORED-OWNER-ASSIGNED'
        : 'REFERENCE-ONLY; CURATED-DISPOSITION-PENDING',
      functionDisposition: (f.functions ?? []).map((fn) => ({
        name: fn.name,
        line: fn.line,
        endLine: fn.endLine,
        exported: fn.exported,
        status: binding
          ? 'OWNED-BY-REVIEWED-MODULE; CONSULT-AUTHORED-CONTRACT-AND-LIMITS'
          : candidates.length
            ? 'MODULE-REFERENCE-LOCATED; FUNCTION-SEMANTICS-REQUIRE-OWNER-RECONCILIATION'
            : 'UNRESOLVED-MODULE-REFERENCE',
      })),
    };
  });
const counts = {
  sourceFiles: rows.length,
  located: rows.filter((r) => r.primary).length,
  unresolved: rows.filter((r) => !r.primary).length,
  curatedModules: rows.filter((r) => r.primary?.evidence === 'curated-reviewed-module').length,
  curatedModuleFunctions: rows
    .filter((r) => r.primary?.evidence === 'curated-reviewed-module')
    .reduce((n, r) => n + r.functionDisposition.length, 0),
  exactPath: rows.filter((r) => r.primary?.evidence === 'exact-source-path').length,
  filename: rows.filter((r) => r.primary?.evidence === 'filename').length,
  stem: rows.filter((r) => r.primary?.evidence === 'delimited-stem').length,
  indexedFunctions: rows.reduce((n, r) => n + r.functionDisposition.length, 0),
};
const report = {
  qualification:
    'Source-to-narrative discovery evidence only. Includes non-Svelte source helpers, entrypoints, declarations, CSS, HTML and JSONC. Function records inherit module reference candidates, never an automatic reviewed/completed label. Exact paths outrank filename then delimited stem; generic stems are excluded. Shared basenames still require interpretation. Svelte components have a separate curated ownership ledger; JSON data has declarative catalogs. No source/test execution.',
  sourceInventoryCapturedAt: inventory.capturedAt,
  sourceInventorySha256: inventorySha256,
  counts,
  rows,
};
writeFileSync(
  join(root, '05-traceability/evidence/helper-semantic-ownership.json'),
  `${JSON.stringify(report, null, 2)}\n`
);
const md = [
  '# Helper source and function ownership reconciliation',
  '',
  "This discovery index supplements the curated component ledger and test assertion index. It includes all discovered non-Svelte source helpers, entrypoints, declarations, CSS, HTML and JSONC files. Plain JSON reconstruction data is supplied separately by the copy/configuration catalogs. A function inside a Svelte component belongs to that component's authored owner.",
  '',
  '**This is not a semantic completion certificate.** An exact module mention, hash or function declaration cannot prove every branch understood. Curated bindings record complete module-source review and its authored owner; remaining functions retain a module-reference-only disposition. A curated module binding still does not prove native execution or independent branch/test coverage for each private function. Candidates retain section, line, evidence kind and excerpt so a broad list cannot silently substitute for a behavioral contract.',
  '',
  `[Machine-readable evidence](evidence/helper-semantic-ownership.json): ${counts.sourceFiles} files, ${counts.located} referenced, ${counts.unresolved} unresolved, ${counts.indexedFunctions} indexed function declarations. References: ${counts.exactPath} exact path, ${counts.filename} filename, ${counts.stem} delimited stem. Generic index/types/global/styles stems are excluded.`,
  '',
  `[Curated review bindings](evidence/helper-review-bindings.json): ${counts.curatedModules} modules / ${counts.curatedModuleFunctions} function declarations in this directly reconciled batch. Earlier complete reads are not denied by an absent binding; the explicit metadata queue remains separate from past review history.`,
  '',
  `Bindings target source-inventory SHA-256 ${inventorySha256}. The generator refuses a different inventory fingerprint until review evidence is reconciled. Current file drift is checked separately by document-validation.json; this is not an atomic repository snapshot.`,
  '',
  '| Source evidence | Indexed function declarations | Located narrative section | Reference kind |',
  '|---|---:|---|---|',
];
for (const row of rows) {
  const p = row.primary;
  md.push(
    `| \`${row.source}\` | ${row.functionDisposition.length} | ${p ? `[${p.section.replaceAll('|', '\\|')}](../${p.document}${p.anchor ? `#${p.anchor}` : ''})` : 'UNRESOLVED'} | ${p?.evidence ?? 'none'} |`
  );
}
md.push(
  '',
  'The review queue must distinguish a missing symbol spelling from a missing behavior. Existing prose can fully specify a helper without naming its exported function; conversely a literal source path in a test-evidence list is not enough. Curated semantic review and the gap ledger remain authoritative. This tool reads the existing inventory and narrative Markdown only, writes these two docs-2 outputs, and never imports or runs the indexed source.',
  ''
);
writeFileSync(join(root, '05-traceability/Helper-Semantic-Ownership.md'), md.join('\n'));
console.log(JSON.stringify(counts, null, 2));
