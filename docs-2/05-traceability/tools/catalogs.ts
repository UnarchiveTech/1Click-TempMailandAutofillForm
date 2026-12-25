/** Extract declarative reconstruction data; never executes application modules. */
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as css from 'css-tree';
import { parse as parseJsonc } from 'jsonc-parser';
import ts from 'typescript';
import { listRepoFiles, REPO_ROOT } from '../../../scripts/source-files.js';

/** The subset of css-tree's node shape this scan reads; css-tree ships no typings. */
type CssNodeLike = css.CssNode;

function requiredCssNode(node: CssNodeLike | undefined): CssNodeLike {
  if (!node) throw new Error('Required CSS node is missing');
  return node;
}

/** Type members carry a name/questionToken/type that the ts.TypeElement union does not expose. */
type TypeMemberLike = ts.TypeElement & {
  name?: ts.Node;
  questionToken?: ts.Node;
  type?: ts.Node;
};

const base = join(REPO_ROOT, 'docs-2');
function save(path: string, value: unknown) {
  const target = join(base, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`);
}
const files = listRepoFiles().filter((file) => !file.startsWith('docs-2/'));
const constants: unknown[] = [];
const runtimeMessages: unknown[] = [];
const handlers: unknown[] = [];
const cssRules: unknown[] = [];
const icons: unknown[] = [];
const iconSupplement: Record<string, unknown> = {
  source: ['src/ui/components/icons/Icon.svelte', 'src/utils/ui/icon-variants.ts'],
  aliases: { gitHub: 'github' },
  rendering: {
    viewBox: '0 -960 960 960',
    fill: 'currentColor',
    variantPrecedesCatalog: true,
    starOutlineWhenNotFilled: true,
    unknownName: 'No glyph rendered',
    chevronTransform:
      'CSS --icon-deg; direction rotation plus numeric rotate prop; RTL CSS composes mirroring',
  },
};
const contentIcons: Record<string, unknown> = {
  source: 'src/ui/components/icons/icon-svg.ts',
  viewBox: '0 0 24 24',
  defaultSize: 16,
  defaultColor: 'currentColor',
  commonAttributes: `xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="\${size}" height="\${size}" fill="\${color}" style="pointer-events:none" aria-hidden="true"`,
  unknownNameFallback: 'logoMark',
  glyphs: {},
};
const recognitionData: unknown[] = [];
const recognitionFiles = new Set([
  'src/entrypoints/content/autofill/generators.ts',
  'src/entrypoints/content/autofill/form-filler.ts',
  'src/entrypoints/content/otp/otp-handler.ts',
  'src/utils/i18n/locale-profile.ts',
  'src/features/intelligence/locale-fill.ts',
]);
for (const file of files.filter(
  (file) => /\.(?:ts|svelte|css)$/.test(file) && file.startsWith('src/')
)) {
  const source = readFileSync(join(REPO_ROOT, file), 'utf8');
  if (/\.(?:css|svelte)$/.test(file)) {
    const styles = file.endsWith('.css')
      ? [{ text: source, offset: 0 }]
      : [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => ({
          text: match[1],
          offset:
            source.slice(0, (match.index ?? 0) + match[0].indexOf('>') + 1).split('\n').length - 1,
        }));
    for (const style of styles) {
      const selectors: string[] = [];
      const contexts: string[] = [];
      try {
        css.walk(css.parse(style.text, { positions: true, parseCustomProperty: false }), {
          enter(node: CssNodeLike) {
            if (node.type === 'Rule') selectors.push(css.generate(requiredCssNode(node.prelude)));
            if (node.type === 'Atrule')
              contexts.push(
                `@${node.name} ${node.prelude ? css.generate(node.prelude) : ''}`.trim()
              );
            if (node.type === 'Declaration')
              cssRules.push({
                file,
                line: (node.loc?.start.line ?? 1) + style.offset,
                selector: selectors.join(' → '),
                context: [...contexts],
                property: node.property,
                value: css.generate(requiredCssNode(node.value)),
                important: !!node.important,
              });
          },
          leave(node: CssNodeLike) {
            if (node.type === 'Rule') selectors.pop();
            if (node.type === 'Atrule') contexts.pop();
          },
        });
      } catch (error) {
        cssRules.push({ file, parseError: String(error), status: 'UNVERIFIED' });
      }
    }
  }
  if (!/\.(?:ts|svelte)$/.test(file)) continue;
  // Preserve original offsets even with multiple script blocks or a script
  // below a leading comment. Joining bodies made evidence lines ambiguous.
  let script = source;
  if (file.endsWith('.svelte')) {
    const segments: string[] = [];
    let cursor = 0;
    for (const match of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
      const bodyStart = (match.index ?? 0) + match[0].indexOf('>') + 1;
      segments.push(source.slice(cursor, bodyStart).replace(/[^\r\n]/g, ' '), match[1]);
      cursor = bodyStart + match[1].length;
    }
    segments.push(source.slice(cursor).replace(/[^\r\n]/g, ' '));
    script = segments.join('');
  }
  const tree = ts.createSourceFile(file, script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const vars = new Map<string, ts.Expression>();
  const line = (node: ts.Node) => tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
  function value(node: ts.Expression, depth = 0): unknown {
    if (depth > 8) return { expression: node.getText(tree).slice(0, 300) };
    if (
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isParenthesizedExpression(node)
    )
      return value(node.expression, depth + 1);
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (ts.isPrefixUnaryExpression(node)) {
      const operand = value(node.operand, depth + 1);
      if (typeof operand === 'number' && node.operator === ts.SyntaxKind.MinusToken)
        return -operand;
      if (typeof operand === 'number' && node.operator === ts.SyntaxKind.PlusToken) return operand;
    }
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isIdentifier(node)) {
      const bound = vars.get(node.text);
      if (bound) return value(bound, depth + 1);
    }
    if (ts.isArrayLiteralExpression(node))
      return node.elements.map((element) => value(element as ts.Expression, depth + 1));
    if (ts.isObjectLiteralExpression(node)) {
      const result: Record<string, unknown> = Object.create(null);
      for (const prop of node.properties)
        if (ts.isPropertyAssignment(prop)) {
          const name = prop.name.getText(tree).replace(/^['"]|['"]$/g, '');
          result[name] = value(prop.initializer, depth + 1);
        }
      return result;
    }
    if (ts.isNewExpression(node) && ['Set', 'Map'].includes(node.expression.getText(tree))) {
      const initial = node.arguments?.[0];
      if (initial && ts.isArrayLiteralExpression(initial))
        return {
          container: node.expression.getText(tree),
          values: value(initial, depth + 1),
        };
    }
    if (ts.isBinaryExpression(node)) {
      const a = value(node.left, depth + 1),
        b = value(node.right, depth + 1);
      if (typeof a === 'number' && typeof b === 'number') {
        if (node.operatorToken.kind === ts.SyntaxKind.AsteriskToken) return a * b;
        if (node.operatorToken.kind === ts.SyntaxKind.SlashToken) return a / b;
        if (node.operatorToken.kind === ts.SyntaxKind.PlusToken) return a + b;
        if (node.operatorToken.kind === ts.SyntaxKind.MinusToken) return a - b;
      }
    }
    return { expression: node.getText(tree).slice(0, 500) };
  }
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      vars.set(node.name.text, node.initializer);
      if (/^[A-Z][A-Z_\d]+$/.test(node.name.text))
        constants.push({
          file,
          line: line(node),
          name: node.name.text,
          value: value(node.initializer),
        });
      if (
        recognitionFiles.has(file) &&
        (ts.isArrayLiteralExpression(node.initializer) ||
          ts.isObjectLiteralExpression(node.initializer))
      ) {
        const literal = value(node.initializer);
        if (!JSON.stringify(literal).includes('"expression":')) {
          let parent: ts.Node | undefined = node.parent;
          while (parent && !ts.isFunctionDeclaration(parent)) parent = parent.parent;
          recognitionData.push({
            file,
            line: line(node),
            function: parent && ts.isFunctionDeclaration(parent) ? parent.name?.text : null,
            name: node.name.text,
            value: literal,
          });
        }
      }
    }
    if (
      file === 'src/utils/types.ts' &&
      ts.isTypeAliasDeclaration(node) &&
      ['BackgroundMessage', 'ContentMessage'].includes(node.name.text) &&
      ts.isUnionTypeNode(node.type)
    ) {
      for (const member of node.type.types)
        if (ts.isTypeLiteralNode(member))
          runtimeMessages.push({
            direction: node.name.text,
            line: line(member),
            fields: member.members.map((field) => {
              const shaped = field as TypeMemberLike;
              return {
                name: shaped.name?.getText(tree),
                optional: !!shaped.questionToken,
                type: shaped.type?.getText(tree),
              };
            }),
          });
    }
    if (
      file.endsWith('runtime/message-handler.ts') &&
      ts.isPropertyAssignment(node) &&
      ts.isObjectLiteralExpression(node.parent) &&
      ts.isVariableDeclaration(node.parent.parent) &&
      ts.isIdentifier(node.parent.parent.name) &&
      node.parent.parent.name.text === 'handlers' &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
    ) {
      const sends: unknown[] = [],
        calls = new Set<string>(),
        guards: unknown[] = [];
      const walk = (child: ts.Node) => {
        if (ts.isCallExpression(child)) {
          calls.add(child.expression.getText(tree));
          if (child.expression.getText(tree) === 'sendResponse' && child.arguments[0])
            sends.push(value(child.arguments[0]));
        }
        if (ts.isIfStatement(child))
          guards.push({
            line: line(child),
            condition: child.expression.getText(tree).slice(0, 350),
          });
        ts.forEachChild(child, walk);
      };
      walk(node.initializer.body);
      handlers.push({
        name: node.name.getText(tree),
        line: line(node),
        responses: sends,
        calls: [...calls],
        guards,
      });
    }
    if (
      file.endsWith('icons/Icon.svelte') &&
      ts.isPropertyAssignment(node) &&
      (ts.isStringLiteralLike(node.initializer) ||
        ts.isNoSubstitutionTemplateLiteral(node.initializer)) &&
      node.initializer.text.includes('<svg')
    )
      icons.push({
        name: node.name.getText(tree).replace(/^['"]|['"]$/g, ''),
        svg: node.initializer.text,
        line: line(node),
      });
    ts.forEachChild(node, visit);
  };
  visit(tree);
  if (file.endsWith('icons/icon-svg.ts')) {
    const extractMarkup = (node: ts.Node) => {
      if (ts.isCaseClause(node) && ts.isStringLiteralLike(node.expression)) {
        const returned = node.statements.find(ts.isReturnStatement)?.expression;
        if (returned)
          (contentIcons.glyphs as Record<string, unknown>)[node.expression.text] = {
            svgTemplate:
              ts.isTemplateExpression(returned) || ts.isNoSubstitutionTemplateLiteral(returned)
                ? returned.getText(tree).slice(1, -1)
                : undefined,
            reference: ts.isCallExpression(returned)
              ? returned.expression.getText(tree)
              : undefined,
          };
      }
      if (ts.isFunctionDeclaration(node) && node.name?.text === 'logoMarkSvg') {
        const returned = node.body?.statements.find(ts.isReturnStatement)?.expression;
        if (returned) contentIcons.logoMarkSvgTemplate = returned.getText(tree).slice(1, -1);
      }
      ts.forEachChild(node, extractMarkup);
    };
    extractMarkup(tree);
  }
  if (file.endsWith('icons/Icon.svelte') || file.endsWith('ui/icon-variants.ts')) {
    for (const name of ['CHEVRON_PATH', 'CHEVRON_DIR', 'FILL0', 'FILL1']) {
      const expression = vars.get(name);
      if (expression) iconSupplement[name] = value(expression);
    }
  }
}
save('02-interface/Design-Tokens.json', cssRules);
save('02-interface/Icon-Assets.json', icons);
save('02-interface/Icon-Variants.json', iconSupplement);
save('02-interface/Content-Icon-Assets.json', contentIcons);
save('03-architecture/Constant-Catalog.json', constants);
save('03-architecture/configuration/generation-and-field-data.json', recognitionData);
save('03-architecture/Runtime-Messages.json', runtimeMessages);
save('05-traceability/evidence/handler-contracts.json', handlers);
for (const file of [
  'providers.jsonc',
  'providers.schema.jsonc',
  'domain-policy.jsonc',
  'identity-field-maps.jsonc',
  'otp-detection-lexicon.json',
])
  save(
    `03-architecture/configuration/${file.replace(/\.jsonc$/, '.json')}`,
    parseJsonc(readFileSync(join(REPO_ROOT, 'src/config', file), 'utf8'))
  );
for (const locale of ['en', 'ar', 'de', 'es', 'fr', 'ja', 'th', 'zh'])
  save(
    `02-interface/copy/${locale}.json`,
    JSON.parse(readFileSync(join(REPO_ROOT, `src/locales/${locale}.json`), 'utf8'))
  );
const assets = files.filter(
  (file) => file.startsWith('public/') && /\.(?:png|webp|svg|wav|mp3|woff2?)$/.test(file)
);
for (const file of assets) {
  const target = join(base, '02-interface/assets', file.slice('public/'.length));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(REPO_ROOT, file), target);
}
save(
  '02-interface/Asset-Catalog.json',
  assets.map((file) => {
    const data = readFileSync(join(REPO_ROOT, file));
    return {
      source: file,
      artifact: `assets/${file.slice('public/'.length)}`,
      bytes: data.length,
      sha256: createHash('sha256').update(data).digest('hex'),
    };
  })
);
console.log(
  JSON.stringify({
    constants: constants.length,
    messages: runtimeMessages.length,
    handlers: handlers.length,
    cssDeclarations: cssRules.length,
    icons: icons.length,
    assets: assets.length,
  })
);
