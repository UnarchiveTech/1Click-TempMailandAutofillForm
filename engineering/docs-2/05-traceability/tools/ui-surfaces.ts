/** Documentation-only markup evidence. No application module is executed. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'svelte/compiler';
import { collectSourceFiles, REPO_ROOT } from '../../../scripts/source-files.js';

/** The Svelte compiler AST surface this walk reads; the public AST type is far larger. */
interface AstNodeLike {
  type?: string;
  name?: string;
  start?: number;
  end?: number;
  data?: string;
  attributes?: AstAttributeLike[];
  fragment?: unknown;
  expression?: { start: number; end: number };
  test?: { start: number; end: number };
  consequent?: unknown;
  alternate?: unknown;
  body?: unknown;
  fallback?: unknown;
  pending?: unknown;
  then?: unknown;
  catch?: unknown;
  [key: string]: unknown;
}

interface AstAttributeLike {
  type: string;
  name?: string;
  start: number;
  end: number;
  expression?: { start: number; end: number };
}

/** One control row of the generated UI catalog. */
interface ControlRow {
  id: string;
  componentId: string;
  path: string;
  line: number;
  tag: string;
  parents: string[];
  conditions: string[];
  attributes: Record<string, string>;
  content: string;
}

interface ParseFailure {
  path: string;
  error: string;
}

const rows: ControlRow[] = [];
const failures: ParseFailure[] = [];
const interesting = new Set([
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'summary',
  'dialog',
  'Btn',
  'IconButton',
  'Checkbox',
  'Toggle',
  'Dropdown',
  'Tabs',
  'SearchBar',
  'SearchFilterHeader',
  'ModalDialog',
  'ConfirmDialog',
  'BottomSheet',
  'MasterPasswordModal',
  'TagDialog',
  'CreateAddressDialog',
  'QrDialog',
]);
for (const path of collectSourceFiles({ dirs: ['src'], extensions: ['.svelte'] })) {
  const source = readFileSync(join(REPO_ROOT, path), 'utf8');
  let ast: ReturnType<typeof parse>;
  try {
    ast = parse(source, { modern: true });
  } catch (error) {
    failures.push({ path, error: String(error) });
    continue;
  }
  const componentId = `CMP-${createHash('sha256').update(path).digest('hex').slice(0, 8).toUpperCase()}`;
  let ordinal = 0;
  const compact = (start: number, end: number) =>
    source.slice(start, end).replace(/\s+/g, ' ').trim();
  function walk(node: unknown, conditions: string[] = [], parents: string[] = []) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, conditions, parents);
      return;
    }
    const current = node as AstNodeLike;
    if (['Script', 'StyleSheet'].includes(current.type ?? '')) return;
    if (current.type === 'IfBlock' && current.test) {
      const test = compact(current.test.start, current.test.end);
      walk(current.consequent, [...conditions, test], parents);
      walk(current.alternate, [...conditions, `NOT (${test})`], parents);
      return;
    }
    if (current.type === 'EachBlock' && current.expression) {
      const each = compact(current.expression.start, current.expression.end);
      walk(current.body, [...conditions, `FOR EACH ${each}`], parents);
      walk(current.fallback, [...conditions, `EMPTY ${each}`], parents);
      return;
    }
    if (current.type === 'AwaitBlock' && current.expression) {
      const expression = compact(current.expression.start, current.expression.end);
      walk(current.pending, [...conditions, `PENDING ${expression}`], parents);
      walk(current.then, [...conditions, `RESOLVED ${expression}`], parents);
      walk(current.catch, [...conditions, `REJECTED ${expression}`], parents);
      return;
    }
    const name = typeof current.name === 'string' ? current.name : '';
    const nextParents = name ? [...parents, name] : parents;
    if (interesting.has(name)) {
      ordinal++;
      const attributes: Record<string, string> = {};
      for (const attribute of current.attributes ?? []) {
        if (attribute.type === 'SpreadAttribute' && attribute.expression) {
          attributes.spread = compact(attribute.expression.start, attribute.expression.end);
          continue;
        }
        const key = attribute.name;
        if (!key) continue;
        const raw = compact(attribute.start, attribute.end);
        // Preserve callback identity, not large inline implementation bodies.
        attributes[key] =
          raw.length <= 220
            ? raw
            : `${key}: inline callback/expression; see handler index (not copied)`;
      }
      const textNodes: string[] = [];
      function collect(node: unknown) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(collect);
          return;
        }
        const inner = node as AstNodeLike;
        if (inner.type === 'Text' && inner.data?.trim()) textNodes.push(inner.data.trim());
        if (inner.type === 'ExpressionTag' && inner.expression) {
          const expression = compact(inner.expression.start, inner.expression.end);
          if (expression.length <= 180) textNodes.push(expression);
          return;
        }
        if (inner.name && interesting.has(inner.name)) return;
        for (const [key, value] of Object.entries(inner))
          if (!['attributes', 'metadata', 'parent', 'loc'].includes(key)) collect(value);
      }
      collect(current.fragment);
      rows.push({
        id: `UIA-${componentId.slice(4)}-${String(ordinal).padStart(3, '0')}`,
        componentId,
        path,
        line: source.slice(0, current.start ?? 0).split('\n').length,
        tag: name,
        parents,
        conditions,
        attributes,
        content: textNodes.join(' / ').slice(0, 500),
      });
    }
    for (const [key, value] of Object.entries(current))
      if (
        ![
          'attributes',
          'metadata',
          'parent',
          'loc',
          'instance',
          'module',
          'css',
          'expression',
          'test',
        ].includes(key)
      )
        walk(value, conditions, nextParents);
  }
  walk(ast.fragment);
}
const escapeCell = (value: unknown) =>
  String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
let md = '# UI control and transient-surface catalog\n\n';
md +=
  'Generated from the Svelte compiler AST, in source order. IDs identify controls in this specification snapshot. This is a complete structural enumeration of the named native/shared controls in parsed first-party Svelte markup, **not** a claim that every event handler is behavior-verified. Content-script-created DOM, dynamic component aliases, CSS pseudo controls and snippet-generated markup require the authored interaction specification. Conditions are exact expression evidence; translate copy keys using the supplied dictionaries. An inline callback omitted for size must be resolved through authored behavior or recorded as a gap.\n\n';
let previous = '';
for (const row of rows) {
  if (previous !== row.path) {
    previous = row.path;
    md += `\n## ${row.componentId} — ${row.path}\n\n| Control | Element | Conditional visibility | Relevant contract | Text/content | Source line |\n|---|---|---|---|---|---|\n`;
  }
  const contract = Object.entries(row.attributes)
    .map(([key, value]) => `${key}: ${value}`)
    .join('; ');
  md += `| ${row.id} | ${row.tag} | ${escapeCell(row.conditions.join(' AND ') || 'No enclosing conditional')} | ${escapeCell(contract)} | ${escapeCell(row.content)} | ${row.line} |\n`;
}
md += `\n## Parser coverage\n\n${failures.length ? failures.map((item) => `${item.path}: ${item.error}`).join('\n') : 'All discovered Svelte files parsed successfully.'}\n`;
writeFileSync(
  join(REPO_ROOT, 'docs-2/05-traceability/evidence/ui-controls.json'),
  `${JSON.stringify({ rows, failures }, null, 2)}\n`
);
writeFileSync(join(REPO_ROOT, 'docs-2/05-traceability/UI-Control-Catalog.md'), md);
console.log(JSON.stringify({ controls: rows.length, parseFailures: failures.length }));
