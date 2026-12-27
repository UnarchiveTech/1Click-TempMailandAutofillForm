/** Documentation data export only. No app imports, build, rendering or network. */
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import * as css from 'css-tree';

const docsRoot = resolve(import.meta.dir, '../..');
const repoRoot = resolve(docsRoot, '..');
const inventoryBytes = readFileSync(
  resolve(docsRoot, '05-traceability/evidence/repository-inventory.json')
);
const reviewedInventorySha256 = '1a0801c9005cc4961b47095fe2c2ad194601a2b36a80aebfc6f051bcae492602';
if (createHash('sha256').update(inventoryBytes).digest('hex') !== reviewedInventorySha256) {
  throw new Error('Inventory changed; reconcile the reviewed site inputs before exporting');
}
const inventory = JSON.parse(inventoryBytes.toString('utf8')) as {
  files: Array<{ path: string; sha256: string }>;
};
const known = new Map(inventory.files.map((entry) => [entry.path, entry.sha256.toLowerCase()]));
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
function checkedRead(path: string): Buffer {
  if (!known.has(path)) throw new Error(`Not in reviewed inventory: ${path}`);
  const bytes = readFileSync(resolve(repoRoot, path));
  if (hash(bytes) !== known.get(path)) throw new Error(`Source drift, review first: ${path}`);
  return bytes;
}
function destination(path: string): string {
  const result = resolve(docsRoot, path);
  const rel = relative(docsRoot, result);
  if (isAbsolute(rel) || rel === '..' || rel.startsWith('../') || rel.startsWith('..\\')) {
    throw new Error('Output must remain inside docs-2');
  }
  return result;
}

type NodeLike = css.CssNode;
type Declaration = { property: string; value: string; important: boolean };
type Rule =
  | { kind: 'rule'; selector: string; line: number; declarations: Declaration[] }
  | { kind: 'media'; condition: string; line: number; rules: Rule[] };
function children(node: NodeLike): NodeLike[] {
  if (!node.children) throw new Error(`Missing children for ${node.type}`);
  return node.children.toArray();
}
function rules(node: NodeLike): Rule[] {
  return children(node).map((child) => {
    if (child.type === 'Rule' && child.block && child.prelude) {
      return {
        kind: 'rule',
        selector: css.generate(child.prelude),
        line: child.loc?.start.line ?? 0,
        declarations: children(child.block).map((decl) => {
          if (decl.type !== 'Declaration' || !decl.property || !decl.value)
            throw new Error(`Unexpected rule child ${decl.type}`);
          return {
            property: decl.property,
            value: css.generate(decl.value),
            important: !!decl.important,
          };
        }),
      };
    }
    if (child.type === 'Atrule' && child.name === 'media' && child.block && child.prelude) {
      return {
        kind: 'media',
        condition: css.generate(child.prelude),
        line: child.loc?.start.line ?? 0,
        rules: rules(child.block),
      };
    }
    throw new Error(`Unsupported stylesheet node ${child.type}/${child.name}`);
  });
}
function serialize(rows: Rule[]): string {
  return rows
    .map((row) =>
      row.kind === 'media'
        ? `@media ${row.condition}{${serialize(row.rules)}}`
        : `${row.selector}{${row.declarations.map((decl) => `${decl.property}:${decl.value}${decl.important ? '!important' : ''};`).join('')}}`
    )
    .join('');
}
const cssSourcePath = 'docs-site/styles.css';
const cssBytes = checkedRead(cssSourcePath);
const cssTree = css.parse(cssBytes.toString('utf8'), {
  positions: true,
  parseCustomProperty: false,
  onParseError(error: Error) {
    throw error;
  },
});
const styleRules = rules(cssTree);
const roundTrip = css.parse(serialize(styleRules), {
  parseCustomProperty: false,
  onParseError(error: Error) {
    throw error;
  },
});
if (css.generate(roundTrip) !== css.generate(cssTree))
  throw new Error('CSS data round-trip differs from parsed source');

const order = [
  'index',
  'installation',
  'mailbox',
  'autofill',
  'automation',
  'settings',
  'privacy',
  'webmcp',
];
const labels = [
  'Overview',
  'Installation',
  'Mailbox',
  'Autofill',
  'Automation',
  'Settings',
  'Privacy',
  'WebMCP',
];
const articlePaths = inventory.files.filter((entry) =>
  /^docs-site\/content\/[^/]+\.md$/.test(entry.path)
);
if (
  articlePaths.length !== order.length ||
  articlePaths.some((entry) => !order.some((slug) => entry.path === `docs-site/content/${slug}.md`))
) {
  throw new Error('Article set changed; reconcile site order and new content');
}
const articles = order.map((slug, index) => {
  const source = `docs-site/content/${slug}.md`;
  const bytes = checkedRead(source);
  const markdown = bytes.toString('utf8');
  const headings = [...markdown.matchAll(/^# (.+)$/gm)];
  if (!headings.length) throw new Error(`Article has no H1: ${slug}`);
  return {
    slug,
    label: labels[index],
    title: headings.at(-1)?.[1].trim(),
    source,
    sourceSha256: hash(bytes),
    sourceBytes: bytes.length,
    markdown,
  };
});

const builderPath = 'scripts/docs-build.ts';
const builder = checkedRead(builderPath).toString('utf8');
const names = [
  'light',
  'auto',
  'dark',
  'search',
  'chrome',
  'firefox',
  'safari',
  'edge',
  'install',
  'demo',
  'close',
  'releases',
];
const svgMatches = [...builder.matchAll(/<svg\b[^>]*>[\s\S]*?<\/svg>/g)];
if (svgMatches.length !== names.length)
  throw new Error('Site SVG set changed; review glyph names/extraction');
const glyphs = svgMatches.map((match, index) => {
  if (match[0].includes('${')) throw new Error('Site SVG is no longer a literal graphic');
  return {
    name: names[index],
    line: builder.slice(0, match.index).split('\n').length,
    svg: match[0],
  };
});

const screenshots = inventory.files.filter((entry) =>
  /^docs-site\/public\/screenshots\/[A-Za-z0-9._-]+\.png$/.test(entry.path)
);
if (screenshots.length !== 38)
  throw new Error('Screenshot set changed; inspect retained capture provenance');
const copies = screenshots.map((entry) => {
  const bytes = checkedRead(entry.path);
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    throw new Error(`Not a PNG: ${entry.path}`);
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height) throw new Error(`Missing PNG dimensions: ${entry.path}`);
  const file = entry.path.split('/').at(-1) as string;
  const counterpart = file.includes('-light.')
    ? file.replace('-light.', '-dark.')
    : file.replace('-dark.', '-light.');
  if (!screenshots.some((other) => other.path.endsWith(`/${counterpart}`)) || counterpart === file)
    throw new Error(`Missing screenshot pair: ${file}`);
  return {
    source: entry.path,
    artifact: `04-engineering/documentation-site/screenshots/${file}`,
    bytes: bytes.length,
    sha256: hash(bytes),
    width,
    height,
  };
});

const base = '04-engineering/documentation-site/';
const exports = [
  {
    path: `${base}Articles.json`,
    value: {
      qualification:
        'Exact published Markdown content snapshot, including stale claims/typos. It is site content, not authority over source-reviewed extension behavior.',
      pageOrder: order,
      articles,
    },
  },
  {
    path: `${base}Styles.json`,
    value: {
      source: cssSourcePath,
      sourceSha256: hash(cssBytes),
      qualification:
        'Ordered selector/property/value/media data, comments omitted. Canonical parsed CSS round-trip verified. No browser rendering or computed-style guarantee.',
      canonicalRoundTrip: true,
      rules: styleRules,
    },
  },
  {
    path: `${base}Glyphs.json`,
    value: {
      source: builderPath,
      sourceSha256: hash(builder),
      qualification:
        'Twelve literal site SVGs only. Shared shell structure/semantics documented separately; no app/site build executed.',
      glyphs,
    },
  },
];
const artifactRecords: Array<{ path: string; bytes: number; sha256: string }> = [];
for (const output of exports) {
  const bytes = Buffer.from(`${JSON.stringify(output.value, null, 2)}\n`);
  const target = destination(output.path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  artifactRecords.push({
    path: output.path,
    bytes: bytes.length,
    sha256: hash(readFileSync(target)),
  });
}
for (const copy of copies) {
  const target = destination(copy.artifact);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(resolve(repoRoot, copy.source), target);
  if (hash(readFileSync(target)) !== copy.sha256)
    throw new Error(`Copy verification failed: ${copy.artifact}`);
}
const manifest = {
  qualification:
    'Retained repository documentation screenshots, not new captures and not proof they match every current source state. All original assets copied byte-for-byte. Exact published prose may contradict current implementation; use authored application specifications for app behavior.',
  sourceInventorySha256: hash(
    readFileSync(resolve(docsRoot, '05-traceability/evidence/repository-inventory.json'))
  ),
  artifacts: artifactRecords,
  screenshots: copies,
};
writeFileSync(destination(`${base}Provenance.json`), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      articles: articles.length,
      glyphs: glyphs.length,
      screenshotFiles: copies.length,
      canonicalCssRoundTrip: true,
      qualification:
        'Docs-only data parsing/copy; no application execution, build, capture or network.',
    },
    null,
    2
  )
);
