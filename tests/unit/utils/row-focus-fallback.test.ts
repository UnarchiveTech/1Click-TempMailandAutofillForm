import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import * as csstree from 'css-tree';

test('row focus remains visible when :has() is unsupported', () => {
  const css = readFileSync('src/styles/row-surfaces.css', 'utf8');
  const ast = csstree.parse(css);
  let parentFocus = false;
  let childFallback = false;
  let childSuppressionIsGuarded = false;
  csstree.walk(ast, function (this: { atrule?: { prelude?: csstree.CssNode } | null }, node) {
    if (node.type !== 'Rule' || !node.prelude || !node.block) return;
    const selector = csstree.generate(node.prelude);
    const declarations = csstree.generate(node.block);
    if (selector === '.row-surface:focus-visible' && declarations.includes('outline:2px solid')) {
      parentFocus = true;
    }
    if (selector === '.row-surface [data-row-primary]:focus-visible') {
      const condition = this.atrule?.prelude ? csstree.generate(this.atrule.prelude) : '';
      if (declarations.includes('outline:2px solid')) {
        childFallback = condition.startsWith('not ') && condition.includes('selector(:has(*))');
      }
      if (declarations.includes('outline:none')) {
        childSuppressionIsGuarded = condition === 'selector(:has(*))';
      }
    }
  });
  expect(parentFocus).toBe(true);
  expect(childFallback).toBe(true);
  expect(childSuppressionIsGuarded).toBe(true);
});
