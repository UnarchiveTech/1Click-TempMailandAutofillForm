/** Documentation-only inspection. Reads application files; writes only docs-2. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, posix } from 'node:path';
import ts from 'typescript';
import { listRepoFiles, REPO_ROOT } from '../../../scripts/source-files.js';

/** One row of the repository inventory emitted to repository-inventory.json. */
interface InventoryFile {
  path: string;
  bytes: number;
  sha256: string;
  lines: number | null;
  inspection: string;
  propsType?: string;
  imports?: ImportReference[];
  functions?: FunctionSignature[];
  declarations?: { name: string; kind: string; line: number }[];
}

interface ImportReference {
  module: string;
  resolved: string | null;
  names: string;
  line: number;
  kind: 'static' | 'dynamic';
}

interface FunctionSignature {
  name: string;
  parameters: { name: string; type?: string; optional: boolean }[];
  returns?: string;
  async: boolean;
  exported: boolean;
  line: number;
  endLine: number;
}

interface TypeField {
  name: string;
  optional: boolean;
  type: string;
  line: number;
}

interface TypeDeclaration {
  name: string;
  kind: 'interface' | 'type';
  fields?: TypeField[];
  type?: string;
  extends?: string[];
  line: number;
}

interface ComponentProp {
  name: string;
  localName?: string;
  default?: string;
  line: number;
  contractOnly?: boolean;
  optional?: boolean;
  type?: string;
}

/** A Svelte component's statically extracted composition record. */
interface ComponentRecord {
  id: string;
  path: string;
  name: string;
  props: ComponentProp[];
  propsType?: string;
  propInterfaces: TypeDeclaration[];
  children: string[];
  imports: ImportReference[];
  events: string[];
  translationKeys: string[];
  conditions: string[];
  snippets: string[];
}

const destination = join(REPO_ROOT, 'docs-2/05-traceability/evidence');
mkdirSync(destination, { recursive: true });
function save(name: string, value: unknown) {
  writeFileSync(join(destination, name), `${JSON.stringify(value, null, 2)}\n`);
}
const files = [...new Set(listRepoFiles())].filter((file) => !file.startsWith('docs-2/'));
function hash(data: Uint8Array) {
  return createHash('sha256').update(data).digest('hex');
}
function localImport(from: string, name: string) {
  if (!name.startsWith('.') && !name.startsWith('@/')) return null;
  const target = name.startsWith('@/')
    ? `src/${name.slice(2)}`
    : posix.normalize(posix.join(posix.dirname(from), name));
  return (
    [
      target,
      target.replace(/\.js$/, '.ts'),
      `${target}.ts`,
      `${target}.svelte`,
      `${target}/index.ts`,
    ].find((file) => existsSync(join(REPO_ROOT, file))) ?? null
  );
}
const metadata: InventoryFile[] = [];
const contracts: { file: string; declarations: TypeDeclaration[] }[] = [];
const components: ComponentRecord[] = [];
const tests: { file: string; line: number; kind: string; title: string }[] = [];
for (const file of files) {
  const bytes = readFileSync(join(REPO_ROOT, file));
  const extension = extname(file);
  const text =
    /\.(?:ts|js|mjs|cjs|svelte|css|jsonc?|md|html|yml|toml|txt)$/.test(file) || !extension
      ? bytes.toString('utf8')
      : '';
  const entry: InventoryFile = {
    path: file,
    bytes: bytes.length,
    sha256: hash(bytes),
    lines: text ? text.split('\n').length : null,
    inspection: 'INDEXED; semantic review tracked separately',
  };
  metadata.push(entry);
  if (!/\.(?:ts|js|svelte)$/.test(file)) continue;
  let script = text;
  let offset = 0;
  if (file.endsWith('.svelte')) {
    const scripts = [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
    script = scripts.map((match) => match[1]).join('\n');
    offset = scripts.length
      ? text.slice(0, (scripts[0].index ?? 0) + scripts[0][0].indexOf('>') + 1).split('\n').length -
        1
      : 0;
  }
  const tree = ts.createSourceFile(
    file.replace(/\.svelte$/, '.ts'),
    script,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const imports: ImportReference[] = [];
  const declarations: TypeDeclaration[] = [];
  const functions: FunctionSignature[] = [];
  const props: ComponentProp[] = [];
  const defaults = new Map<string, string>();
  const handlers = new Set<string>();
  const translationKeys = new Set<string>();
  const line = (node: ts.Node) =>
    tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1 + offset;
  function fields(members: ts.NodeArray<ts.TypeElement>) {
    return members.map((member) => {
      const field = member as ts.PropertySignature;
      return {
        name: field.name?.getText(tree) ?? '',
        optional: !!field.questionToken,
        type: field.type?.getText(tree) ?? member.getText(tree),
        line: line(member),
      };
    });
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier))
      imports.push({
        module: node.moduleSpecifier.text,
        resolved: localImport(file, node.moduleSpecifier.text),
        names: node.importClause?.getText(tree) ?? '',
        line: line(node),
        kind: 'static',
      });
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    )
      imports.push({
        module: node.arguments[0].text,
        resolved: localImport(file, node.arguments[0].text),
        names: '',
        line: line(node),
        kind: 'dynamic',
      });
    if (ts.isInterfaceDeclaration(node))
      declarations.push({
        name: node.name.text,
        kind: 'interface',
        fields: fields(node.members),
        extends: node.heritageClauses?.map((clause) => clause.getText(tree)),
        line: line(node),
      });
    if (ts.isTypeAliasDeclaration(node))
      declarations.push({
        name: node.name.text,
        kind: 'type',
        fields: ts.isTypeLiteralNode(node.type) ? fields(node.type.members) : undefined,
        type: ts.isTypeLiteralNode(node.type) ? undefined : node.type.getText(tree),
        line: line(node),
      });
    if (ts.isFunctionDeclaration(node) && node.name)
      functions.push({
        name: node.name.text,
        parameters: node.parameters.map((parameter) => ({
          name: parameter.name.getText(tree),
          type: parameter.type?.getText(tree),
          optional: !!parameter.questionToken || !!parameter.initializer,
        })),
        returns: node.type?.getText(tree),
        async: !!node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword),
        exported: !!node.modifiers?.some(
          (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
        ),
        line: line(node),
        endLine: tree.getLineAndCharacterOfPosition(node.end).line + 1 + offset,
      });
    if (
      ts.isVariableDeclaration(node) &&
      ts.isObjectBindingPattern(node.name) &&
      node.initializer &&
      ts.isCallExpression(node.initializer) &&
      node.initializer.expression.getText(tree) === '$props'
    ) {
      for (const element of node.name.elements) {
        const name = element.propertyName?.getText(tree) ?? element.name.getText(tree);
        let value = element.initializer?.getText(tree) ?? '(required or inherited)';
        if (/password|token|secret|api.?key/i.test(name) && /^['"`].+['"`]$/.test(value))
          value = '(sensitive literal withheld)';
        defaults.set(name, value.length > 250 ? `${value.slice(0, 250)}…` : value);
        props.push({
          name,
          localName: element.name.getText(tree),
          default: defaults.get(name) ?? value,
          line: line(element),
        });
      }
      const annotation = node.type ?? node.initializer.typeArguments?.[0];
      if (annotation && ts.isTypeLiteralNode(annotation))
        props.push(
          ...fields(annotation.members).map((field) => ({ ...field, contractOnly: true }))
        );
      else if (annotation) entry.propsType = annotation.getText(tree);
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(tree);
      if (
        ['t', '$t', 'tSync', 'translate'].includes(callee) &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      )
        translationKeys.add(node.arguments[0].text);
      if (
        (callee === 'test' ||
          callee === 'it' ||
          callee === 'describe' ||
          callee.startsWith('test.')) &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      )
        tests.push({ file, line: line(node), kind: callee, title: node.arguments[0].text });
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  entry.imports = imports;
  entry.functions = functions;
  entry.declarations = declarations.map((declaration) => ({
    name: declaration.name,
    kind: declaration.kind,
    line: declaration.line,
  }));
  if (declarations.length) contracts.push({ file, declarations });
  if (file.endsWith('.svelte')) {
    for (const match of text.matchAll(/\b(on[a-z]+)\s*=/g)) handlers.add(match[1]);
    const markup = text
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, '');
    const children = [
      ...new Set([...markup.matchAll(/<([A-Z][\w.]*)\b/g)].map((match) => match[1])),
    ];
    components.push({
      id: `CMP-${createHash('sha256').update(file).digest('hex').slice(0, 8).toUpperCase()}`,
      path: file,
      name: posix.basename(file, '.svelte'),
      props,
      propsType: entry.propsType,
      propInterfaces: declarations.filter(
        (declaration) => declaration.kind === 'interface' || declaration.name.endsWith('Props')
      ),
      children,
      imports: imports.filter((item) => item.resolved?.endsWith('.svelte')),
      events: [...handlers].sort(),
      translationKeys: [...translationKeys].sort(),
      conditions: [...markup.matchAll(/\{(?:#if|:else if)\s+([^\n]+?)\}/g)]
        .map((match) => match[1])
        .filter((condition) => condition.length < 300),
      snippets: [...markup.matchAll(/\{#snippet\s+(\w+)\(/g)].map((match) => match[1]),
    });
  }
}
const baselinePath = join(destination, 'outside-docs-2-baseline.json');
if (!existsSync(baselinePath))
  save('outside-docs-2-baseline.json', {
    capturedAt: new Date().toISOString(),
    files: metadata.map(({ path, sha256, bytes }) => ({ path, sha256, bytes })),
  });
save('repository-inventory.json', {
  capturedAt: new Date().toISOString(),
  scope:
    'Existing files accepted by the repository shared lister, excluding docs-2. Gitignored dependencies, secrets, build outputs and scratch data are excluded. Indexing is not semantic verification.',
  counts: { files: metadata.length, components: components.length, testCases: tests.length },
  files: metadata,
});
save('component-contracts.json', components);
save('type-contracts.json', contracts);
save('test-catalog.json', tests);
console.log(
  JSON.stringify({
    files: metadata.length,
    components: components.length,
    typeFiles: contracts.length,
    testCases: tests.length,
    bytes: metadata.reduce((sum, file) => sum + file.bytes, 0),
  })
);
