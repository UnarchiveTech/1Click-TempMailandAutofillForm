/** Read-only application inspection; missing declarative data/report outputs stay inside docs-2. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import * as css from 'css-tree';
import { parse as parseJsonc } from 'jsonc-parser';
import ts from 'typescript';
import type { Diagnostic, RepositoryInventory } from './evidence-types.js';

const root = resolve(import.meta.dir, '../..');
const repo = resolve(root, '..');
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const inventoryBytes = readFileSync(
  resolve(root, '05-traceability/evidence/repository-inventory.json')
);
const inventorySha256 = sha(inventoryBytes);
if (inventorySha256 !== '1a0801c9005cc4961b47095fe2c2ad194601a2b36a80aebfc6f051bcae492602')
  throw new Error('Review changed inventory before cross-checking');
const inventory: RepositoryInventory = JSON.parse(inventoryBytes.toString('utf8'));
const source = new Map<string, Buffer>();
for (const file of inventory.files) {
  const bytes = readFileSync(resolve(repo, file.path));
  if (sha(bytes) !== file.sha256) throw new Error(`Source drift: ${file.path}`);
  source.set(file.path, bytes);
}
function text(path: string): string {
  const bytes = source.get(path);
  if (!bytes) throw new Error(`Source absent from snapshot: ${path}`);
  return bytes.toString('utf8');
}
function outputPath(path: string): string {
  const result = resolve(root, path);
  const rel = relative(root, result);
  if (isAbsolute(rel) || rel === '..' || /^\.\.[\\/]/.test(rel))
    throw new Error('Output outside docs-2');
  return result;
}
const checks: Array<Diagnostic & { equal: boolean }> = [];
const supplied: string[] = [];
function jsonPair(sourcePath: string, artifact: string, jsonc = false, supply = false) {
  const originalBytes = source.get(sourcePath);
  if (!originalBytes) throw new Error(`Source absent from snapshot: ${sourcePath}`);
  const value = jsonc ? parseJsonc(text(sourcePath)) : JSON.parse(text(sourcePath));
  const target = outputPath(artifact);
  if (!existsSync(target) && supply) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`);
    supplied.push(artifact);
  }
  const equal =
    existsSync(target) && isDeepStrictEqual(value, JSON.parse(readFileSync(target, 'utf8')));
  checks.push({
    kind: 'parsed-data-equality',
    source: sourcePath,
    artifact,
    equal,
    sourceSha256: sha(originalBytes),
    artifactSha256: existsSync(target) ? sha(readFileSync(target)) : null,
  });
}
const locales = ['en', 'ar', 'de', 'es', 'fr', 'ja', 'th', 'zh'];
for (const locale of locales) {
  jsonPair(`src/locales/${locale}.json`, `02-interface/copy/${locale}.json`);
  jsonPair(
    `src/locales/background/${locale}.json`,
    `02-interface/copy/background/${locale}.json`,
    false,
    true
  );
  const browserCode = locale === 'zh' ? 'zh_CN' : locale;
  jsonPair(
    `public/_locales/${browserCode}/messages.json`,
    `04-engineering/browser-metadata/${browserCode}/messages.json`,
    false,
    true
  );
  jsonPair(
    `store-listing/${browserCode}.json`,
    `04-engineering/store-metadata/${browserCode}.json`,
    false,
    true
  );
}
for (const name of ['providers', 'providers.schema', 'domain-policy', 'identity-field-maps'])
  jsonPair(`src/config/${name}.jsonc`, `03-architecture/configuration/${name}.json`, true);
jsonPair(
  'src/config/otp-detection-lexicon.json',
  '03-architecture/configuration/otp-detection-lexicon.json'
);
jsonPair(
  'src/config/providers-standard-example.json',
  '03-architecture/configuration/providers-standard-example.json',
  false,
  true
);
jsonPair('package.json', '04-engineering/Package-Manifest.json');
jsonPair('bun.lock', '04-engineering/Dependency-Lock.json', true);

const tree = (path: string) =>
  ts.createSourceFile(path, text(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const typeSource = tree('src/utils/types.ts');
type MessageDeclaration = {
  direction: string;
  fields: Array<{ name?: string; optional: boolean; type?: string }>;
};
const messages: MessageDeclaration[] = [];
for (const statement of typeSource.statements) {
  if (
    !ts.isTypeAliasDeclaration(statement) ||
    !['BackgroundMessage', 'ContentMessage'].includes(statement.name.text) ||
    !ts.isUnionTypeNode(statement.type)
  )
    continue;
  for (const member of statement.type.types)
    if (ts.isTypeLiteralNode(member))
      messages.push({
        direction: statement.name.text,
        fields: member.members.map((field) => {
          if (!ts.isPropertySignature(field))
            throw new Error('Unexpected message field declaration');
          return {
            name: field.name?.getText(typeSource),
            optional: !!field.questionToken,
            type: field.type?.getText(typeSource),
          };
        }),
      });
}
const messageData: MessageDeclaration[] = JSON.parse(
  readFileSync(outputPath('03-architecture/Runtime-Messages.json'), 'utf8')
);
const messageCatalog = messageData.map(({ direction, fields }) => ({ direction, fields }));
checks.push({
  kind: 'declared-runtime-message-shapes',
  equal: isDeepStrictEqual(JSON.parse(JSON.stringify(messages)), messageCatalog),
  sourceMembers: messages.length,
  artifactMembers: messageCatalog.length,
  qualification:
    'Declaration equality under JSON serialization (undefined properties omitted), not runtime admission or response validation.',
});

const handlerSource = tree('src/entrypoints/background/runtime/message-handler.ts');
let handlerNames: string[] | null = null;
for (const statement of handlerSource.statements)
  if (ts.isVariableStatement(statement)) {
    for (const decl of statement.declarationList.declarations)
      if (
        ts.isIdentifier(decl.name) &&
        decl.name.text === 'handlers' &&
        decl.initializer &&
        ts.isObjectLiteralExpression(decl.initializer)
      ) {
        handlerNames = decl.initializer.properties.map((property) => {
          if (!ts.isPropertyAssignment(property)) throw new Error('Unexpected handler declaration');
          return property.name.getText(handlerSource);
        });
      }
  }
const handlerCatalog: Array<{ name: string }> = JSON.parse(
  readFileSync(outputPath('05-traceability/evidence/handler-contracts.json'), 'utf8')
);
checks.push({
  kind: 'registered-handler-name-set',
  equal:
    handlerNames !== null &&
    isDeepStrictEqual([...handlerNames].sort(), handlerCatalog.map((row) => row.name).sort()),
  registered: handlerNames?.length ?? 0,
  cataloged: handlerCatalog.length,
  qualification:
    'Actual top-level dictionary versus recorded function-property names; semantic authorization remains in authored contracts.',
});

type CssDeclaration = {
  file: string;
  selector: string;
  context: string[];
  property: string;
  value: string;
  important: boolean;
};
const cssSourceRows: CssDeclaration[] = [];
for (const [file, bytes] of source) {
  if (!file.startsWith('src/') || !/\.(?:css|svelte)$/.test(file)) continue;
  const raw = bytes.toString('utf8');
  const regions = file.endsWith('.css')
    ? [raw]
    : [...raw.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]);
  for (const region of regions) {
    const selectors: string[] = [];
    const context: string[] = [];
    css.walk(css.parse(region, { parseCustomProperty: false }), {
      enter(node: css.CssNode) {
        if (node.type === 'Rule') {
          if (!node.prelude) throw new Error('Missing rule prelude');
          selectors.push(css.generate(node.prelude));
        }
        if (node.type === 'Atrule')
          context.push(`@${node.name} ${node.prelude ? css.generate(node.prelude) : ''}`.trim());
        if (node.type === 'Declaration') {
          if (!node.property || !node.value) throw new Error('Missing declaration fields');
          cssSourceRows.push({
            file,
            selector: selectors.join(' → '),
            context: [...context],
            property: node.property,
            value: css.generate(node.value),
            important: !!node.important,
          });
        }
      },
      leave(node: css.CssNode) {
        if (node.type === 'Rule') selectors.pop();
        if (node.type === 'Atrule') context.pop();
      },
    });
  }
}
const cssData: CssDeclaration[] = JSON.parse(
  readFileSync(outputPath('02-interface/Design-Tokens.json'), 'utf8')
);
const cssCatalog = cssData.map(({ file, selector, context, property, value, important }) => ({
  file,
  selector,
  context,
  property,
  value,
  important,
}));
checks.push({
  kind: 'all-source-css-declarations',
  equal: isDeepStrictEqual(cssSourceRows, cssCatalog),
  sourceDeclarations: cssSourceRows.length,
  artifactDeclarations: cssCatalog.length,
  qualification:
    'Raw CSS/style regions only; no generated Tailwind, computed styles, native layout or visual equivalence.',
});

const manifestSource = tree('scripts/generate-locale-messages.ts');
function stringMap(name: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const statement of manifestSource.statements)
    if (ts.isVariableStatement(statement))
      for (const decl of statement.declarationList.declarations) {
        if (
          !ts.isIdentifier(decl.name) ||
          decl.name.text !== name ||
          !decl.initializer ||
          !ts.isObjectLiteralExpression(decl.initializer)
        )
          continue;
        for (const property of decl.initializer.properties) {
          if (!ts.isPropertyAssignment(property) || !ts.isStringLiteralLike(property.initializer))
            throw new Error(`Nonliteral metadata map ${name}`);
          result[property.name.getText(manifestSource).replace(/^['"]|['"]$/g, '')] =
            property.initializer.text;
        }
      }
  if (Object.keys(result).length === 0) throw new Error(`Missing metadata map ${name}`);
  return result;
}
const messageKeys = stringMap('MESSAGE_SOURCES');
const screenshotKeys = stringMap('STORE_SOURCES');
const valueAt = (record: unknown, path: string) =>
  path
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined,
      record
    );
for (const locale of locales) {
  const dict = JSON.parse(text(`src/locales/${locale}.json`));
  const code = locale === 'zh' ? 'zh_CN' : locale;
  const actualMessages = JSON.parse(text(`public/_locales/${code}/messages.json`));
  const expectedMessages = Object.fromEntries(
    Object.entries(messageKeys).map(([key, path]) => [key, { message: valueAt(dict, path) }])
  );
  checks.push({
    kind: 'browser-message-source-mapping',
    locale,
    equal: isDeepStrictEqual(expectedMessages, actualMessages),
  });
  const listing = JSON.parse(text(`store-listing/${code}.json`));
  const expectedListing = {
    detail: valueAt(dict, 'store.detail'),
    screenshots: Object.entries(screenshotKeys).map(([name, path]) => ({
      name,
      file: `${name}-light.png`,
      caption: valueAt(dict, path),
    })),
  };
  checks.push({
    kind: 'store-listing-source-mapping',
    locale,
    equal: isDeepStrictEqual(expectedListing, listing),
  });
}

const report = {
  sourceInventorySha256: inventorySha256,
  scope:
    'Entire accepted repository read for source-byte identity; declaration/data checks below are explicit and finite, not a fresh semantic reread of every line.',
  sourceFiles: source.size,
  sourceBytes: [...source.values()].reduce((sum, bytes) => sum + bytes.length, 0),
  missingDataSupplied: supplied,
  checks,
  failures: checks.filter((row) => !row.equal),
  qualification:
    'No application/test module imported or executed, no build/network/browser/native operation and no outside-docs write. JSONC/CSS/TypeScript parser libraries inspect text. Exact data and declaration parity are not independent behavioral or visual proof.',
};
writeFileSync(
  outputPath('05-traceability/evidence/final-cross-check.json'),
  `${JSON.stringify(report, null, 2)}\n`
);
console.log(
  JSON.stringify(
    {
      sourceFiles: report.sourceFiles,
      sourceBytes: report.sourceBytes,
      checks: checks.length,
      missingDataSupplied: supplied.length,
      failures: report.failures,
    },
    null,
    2
  )
);
if (report.failures.length) process.exitCode = 1;
