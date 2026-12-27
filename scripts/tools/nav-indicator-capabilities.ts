import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { collectSourceFiles } from '../lib/source-files.js';
import { stripComments } from '../lib/source-lexer.js';

/** Read the actual indicator producers, never a second list of page names. */
export function discoverIndicatorCapabilities(source: string): Record<string, ('dot' | 'count')[]> {
  const result: Record<string, ('dot' | 'count')[]> = {};
  const tree = ts.createSourceFile(
    'indicators.ts',
    stripComments(source),
    ts.ScriptTarget.Latest,
    true
  );
  const nameOf = (node: ts.PropertyName) =>
    ts.isIdentifier(node) || ts.isStringLiteral(node) ? node.text : '';
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'navIndicators') {
      const init = node.initializer;
      const object = init && ts.isCallExpression(init) ? init.arguments[0] : init;
      if (!object || !ts.isObjectLiteralExpression(object))
        throw new Error('navIndicators must expose a static producer object for build discovery');
      for (const entry of object.properties) {
        if (!ts.isPropertyAssignment(entry) || !ts.isObjectLiteralExpression(entry.initializer))
          throw new Error('Indicator producers must use named object entries');
        const key = nameOf(entry.name);
        if (!key) throw new Error('Indicator page keys must be static');
        const fields = entry.initializer.properties.map((field) =>
          field.name ? nameOf(field.name) : ''
        );
        if (fields.includes('count')) result[key] = ['dot', 'count'];
        else if (fields.includes('dot')) result[key] = ['dot'];
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return result;
}

export function syncIndicatorCapabilities(root: string, check = false): void {
  const result: Record<string, ('dot' | 'count')[]> = {};
  for (const file of collectSourceFiles({ dirs: ['src/ui'], extensions: ['.svelte'] })) {
    const source = readFileSync(resolve(root, file), 'utf8');
    if (!source.includes('navIndicators')) continue;
    for (const block of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
      for (const [key, modes] of Object.entries(discoverIndicatorCapabilities(block[1]))) {
        result[key] = [...new Set([...(result[key] || []), ...modes])];
      }
    }
  }
  const output = `${JSON.stringify(Object.fromEntries(Object.entries(result).sort()), null, 2)}\n`;
  const path = resolve(root, 'src/config/nav-indicator-capabilities.json');
  let existing = '';
  try {
    existing = readFileSync(path, 'utf8');
  } catch {
    /* First build creates the artifact. */
  }
  // Compare parsed values: repository formatting is independent of generation.
  if (existing && JSON.stringify(JSON.parse(existing)) === JSON.stringify(JSON.parse(output)))
    return;
  if (check) throw new Error('Navigation indicator capabilities are stale; run a browser build');
  writeFileSync(path, output);
}
