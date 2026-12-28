import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { discoverIndicatorCapabilities } from '../../../../scripts/tools/nav-indicator-capabilities.js';
import capabilities from '../../../src/config/nav-indicator-capabilities.json';

describe('build-time navigation indicator discovery', () => {
  test('discovers counts, dots and unsupported entries without knowing page names', () => {
    expect(
      discoverIndicatorCapabilities(`const navIndicators = $derived({
      futurePage: { count: total }, noticePage: { dot: notice }, noSignal: { tooltip: label }
    });`)
    ).toEqual({ futurePage: ['dot', 'count'], noticePage: ['dot'] });
  });
  test('ignores comment examples and refuses undiscoverable producers', () => {
    expect(
      discoverIndicatorCapabilities('// const navIndicators = $derived({ fake: { count: 1 } });')
    ).toEqual({});
    expect(() => discoverIndicatorCapabilities('const navIndicators = buildDynamic();')).toThrow();
    expect(() =>
      discoverIndicatorCapabilities('const navIndicators = $derived({ ...unknown });')
    ).toThrow();
  });
  test('the generated contract matches the rendered Footer producers', () => {
    const source = readFileSync('src/ui/blocks/layout/BottomNavBar.svelte', 'utf8');
    const script = source.match(/<script\b[^>]*>([\s\S]*?)<\/script>/)?.[1] || '';
    expect(JSON.stringify(discoverIndicatorCapabilities(script))).toBe(
      JSON.stringify(capabilities)
    );
  });
});
