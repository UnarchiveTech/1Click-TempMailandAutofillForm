/** Render documentation indexes from previously collected evidence. Writes docs-2 only. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../../../scripts/source-files.js';

/** A property row as emitted by inventory.ts into component-contracts.json. */
interface PropField {
  name: string;
  optional?: boolean;
  type?: string;
  line?: number;
  default?: string;
  contractOnly?: boolean;
}

/** One entry of component-contracts.json, narrowed to the fields rendered here. */
interface ComponentContract {
  id: string;
  path: string;
  name: string;
  props: PropField[];
  propsType?: string;
  propInterfaces?: { name: string; fields?: PropField[] }[];
  children: string[];
  imports: { module: string; resolved: string | null; names: string }[];
  events: string[];
  translationKeys: string[];
  conditions: string[];
  snippets: string[];
}

const root = join(REPO_ROOT, 'docs-2');
const read = (file: string) => JSON.parse(readFileSync(join(root, file), 'utf8'));
const components = read('05-traceability/evidence/component-contracts.json') as ComponentContract[];
const byPath = new Map(components.map((component) => [component.path, component]));
const esc = (value: unknown) =>
  String(value ?? '—')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
const inline = (value: unknown) => `\`${esc(value).replace(/`/g, '\\`')}\``;
const edges = new Map<string, string[]>();
for (const component of components) {
  const children = component.imports
    .filter(
      (item) =>
        component.children.includes(item.names.trim()) &&
        item.resolved !== null &&
        byPath.has(item.resolved)
    )
    .map((item) => item.resolved)
    .filter((resolved): resolved is string => resolved !== null);
  edges.set(component.path, [...new Set<string>(children)]);
}
const parents = (path: string) => components.filter((item) => edges.get(item.path)?.includes(path));
const link = (item: ComponentContract) => `[${item.name}](#${item.id.toLowerCase()})`;
let output = '# Component inventory\n\n';
output +=
  'This index defines stable IDs and extracted interface facts for every discovered Svelte component. It includes pages, shells, overlays, and primitives. It does not certify that every import is reachable or every state has been visually verified. Detailed authored behavior in the interface specifications takes precedence over an expression whose meaning is not yet resolved.\n\n';
output +=
  'Defaults below are initializer expressions. “Not specified” means the destructure supplies no initializer; it does not prove the component has no render-time fallback (Btn, for example, resolves defaults at render time). Conditional expressions are source evidence, not a substitute for an authored state machine. Snippet children and dynamic/lazy routing may not be represented by static child edges.\n\n';
output += '| ID | Component | Kind | Source |\n|---|---|---|---|\n';
for (const item of components) {
  const kind = item.path.includes('/entrypoints/')
    ? 'Entrypoint'
    : item.path.includes('/views/')
      ? 'View'
      : item.path.includes('/dialogs/')
        ? 'Dialog'
        : item.path.includes('/primitives/')
          ? 'Primitive'
          : item.path.includes('/composites/')
            ? 'Composite'
            : 'Block';
  output += `| ${item.id} | ${link(item)} | ${kind} | ${inline(item.path)} |\n`;
}
for (const item of components) {
  output += `\n## ${item.id}\n\n### ${item.name}\n\nSource: ${inline(item.path)}.\n\n`;
  const parentItems = parents(item.path);
  output += `Static markup parents: ${parentItems.length ? parentItems.map(link).join(', ') : 'None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review'}.\n\n`;
  const childItems = (edges.get(item.path) ?? []).flatMap((path) => {
    const child = byPath.get(path);
    return child ? [child] : [];
  });
  output += `Resolved child components: ${childItems.length ? childItems.map(link).join(', ') : 'None'}.\n\n`;
  const fields = new Map<string, PropField>();
  for (const contract of item.propInterfaces ?? [])
    for (const field of contract.fields ?? []) {
      if (contract.name === 'Props' || contract.name.endsWith('Props'))
        fields.set(field.name, field);
    }
  for (const field of item.props.filter((field) => field.contractOnly))
    fields.set(field.name, field);
  const names = [
    ...new Set([
      ...item.props.filter((field) => !field.contractOnly).map((field) => field.name),
      ...fields.keys(),
    ]),
  ];
  if (names.length) {
    output +=
      '| Property | Contract | Default / initializer | Evidence line |\n|---|---|---|---|\n';
    for (const name of names) {
      const field = fields.get(name);
      const binding = item.props.find((prop) => prop.name === name && !prop.contractOnly);
      const value =
        binding?.default === '(required or inherited)'
          ? 'Not specified in destructure'
          : (binding?.default ?? 'See inherited/named contract');
      output += `| ${inline(name)} | ${field ? `${field.optional ? 'Optional' : 'Required'}: ${inline(field.type)}` : 'Type from named/inherited contract or inference'} | ${inline(value)} | ${binding?.line ?? field?.line ?? '—'} |\n`;
    }
  } else
    output +=
      'No destructured public properties were found. This is a structural result, not an inferred empty runtime API.\n';
  if (item.propsType)
    output += `\nNamed property contract: ${inline(item.propsType)}; declarative fields are in [type contracts](evidence/type-contracts.json).\n`;
  output += `\nDOM event attributes: ${item.events.length ? item.events.map(inline).join(', ') : 'None found'}.\n`;
  if (item.conditions.length) {
    output += '\nConditional rendering predicates (evaluate in owning component state):\n\n';
    output += `${item.conditions.map((condition) => `- ${inline(condition)}`).join('\n')}\n`;
  }
  if (item.snippets.length)
    output += `\nNamed render regions: ${item.snippets.map(inline).join(', ')}.\n`;
  if (item.translationKeys.length)
    output += `\nCopy keys: ${item.translationKeys.map(inline).join(', ')}. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.\n`;
}
writeFileSync(join(root, '05-traceability/Component-Inventory.md'), output);

const screens = components.filter(
  (item) => item.path.includes('/views/') && !item.path.endsWith('/LoginHealthScorecard.svelte')
);
let matrix = '# Screen–component matrix\n\n';
matrix +=
  'Rows below show source-resolved **static markup composition**, not “always visible.” A component may sit behind a conditional, menu, selected tab, or dialog-open flag. Shared application chrome is listed separately and must not be mistaken for page-local content. Lazy views and snippet routing require the authored screen specification.\n\n';
matrix +=
  '| Screen/source | Direct child components | Descendants through direct static composition |\n|---|---|---|\n';
function descendants(path: string, visited = new Set<string>()): Set<string> {
  for (const child of edges.get(path) ?? []) {
    if (visited.has(child)) continue;
    visited.add(child);
    descendants(child, visited);
  }
  return visited;
}
for (const item of screens) {
  const direct = edges.get(item.path) ?? [];
  const indirect = [...descendants(item.path)].filter((path) => !direct.includes(path));
  const refs = (paths: string[]) =>
    paths
      .map((path) => {
        const comp = byPath.get(path);
        if (!comp) throw new Error(`Missing component contract: ${path}`);
        return `[${comp.name}](Component-Inventory.md#${comp.id.toLowerCase()})`;
      })
      .join(', ') || 'None resolved';
  matrix += `| ${inline(item.name)} (${inline(item.path)}) | ${refs(direct)} | ${refs(indirect)} |\n`;
}
matrix +=
  '\n## Shared chrome and overlay owners\n\n| Owner | Direct markup components |\n|---|---|\n';
for (const item of components.filter((item) =>
  /\/(AppLayout|AppShell|Header|Footer|SidebarNav|ModalDialog|BottomSheet)\.svelte$/.test(item.path)
)) {
  matrix += `| ${item.name} | ${
    (edges.get(item.path) ?? [])
      .map((path) => {
        const child = byPath.get(path);
        if (!child) throw new Error(`Missing component contract: ${path}`);
        return child.name;
      })
      .join(', ') || 'None resolved'
  } |\n`;
}
matrix +=
  '\n## Reverse usage\n\nEvery component is accounted for below, including those with no statically resolved parent. “No parent” is an analysis obligation, not a claim of dead code.\n\n| Component ID/name | Resolved immediate parents |\n|---|---|\n';
for (const item of components)
  matrix += `| ${item.id} ${item.name} | ${
    parents(item.path)
      .map((parent) => parent.name)
      .join(', ') || 'None resolved; review dynamic/snippet/entrypoint usage'
  } |\n`;
writeFileSync(join(root, '05-traceability/Screen-Component-Matrix.md'), matrix);
writeFileSync(
  join(root, '05-traceability/evidence/component-edges.json'),
  `${JSON.stringify(Object.fromEntries(edges), null, 2)}\n`
);
const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
writeFileSync(
  join(root, '04-engineering/Toolchain-Catalog.json'),
  `${JSON.stringify({ version: pkg.version, scripts: pkg.scripts, dependencies: pkg.dependencies, devDependencies: pkg.devDependencies, overrides: pkg.overrides }, null, 2)}\n`
);
console.log(
  JSON.stringify({
    components: components.length,
    screens: screens.length,
    componentInventoryBytes: output.length,
    matrixBytes: matrix.length,
  })
);
