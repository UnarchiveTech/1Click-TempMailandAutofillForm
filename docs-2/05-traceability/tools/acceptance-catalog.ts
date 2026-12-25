import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const definitions: Array<{
  id: string;
  document: string;
  line: number;
  section: string;
  cells: string[];
}> = [];
const files: string[] = [];
function visit(dir: string) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) visit(path);
    else if (item.name.endsWith('.md')) files.push(path);
  }
}
visit(root);
for (const file of files.sort()) {
  const document = relative(root, file).replaceAll('\\', '/');
  let section = '';
  let fenced = false;
  for (const [index, line] of readFileSync(file, 'utf8').split(/\r?\n/).entries()) {
    if (/^```/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    if (heading) section = heading[1];
    const match = /^\|\s*(AC-[A-Z][A-Z0-9-]*-\d{3})\s*\|(.+)\|\s*$/.exec(line);
    if (!match) continue;
    definitions.push({
      id: match[1],
      document,
      line: index + 1,
      section,
      cells: match[2].split(/(?<!\\)\|/).map((cell) => cell.trim()),
    });
  }
}
const byId = new Map<string, typeof definitions>();
for (const definition of definitions) {
  const list = byId.get(definition.id) ?? [];
  list.push(definition);
  byId.set(definition.id, list);
}
const duplicates = [...byId]
  .filter(([, values]) => values.length > 1)
  .map(([id, values]) => ({
    id,
    locations: values.map((value) => `${value.document}:${value.line}`),
  }));
const report = {
  generatedAt: new Date().toISOString(),
  qualification:
    'Source-derived acceptance rows extracted from documentation tables, not executed tests. Inline/range-only cases remain in their owning prose. No claim of exhaustive assertion coverage.',
  definitions,
  duplicates,
};
writeFileSync(
  join(root, '05-traceability/evidence/acceptance-catalog.json'),
  `${JSON.stringify(report, null, 2)}\n`
);
console.log(JSON.stringify({ acceptanceRows: definitions.length, duplicates }, null, 2));
if (duplicates.length) process.exitCode = 1;
