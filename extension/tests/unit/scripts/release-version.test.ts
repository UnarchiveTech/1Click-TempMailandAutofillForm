import { describe, expect, test } from 'bun:test';
import {
  compareVersions,
  numberBeta,
  shouldRelease,
} from '../../../../scripts/lib/release-version';

describe('release version order', () => {
  test('orders betas by number and puts stable after them', () => {
    const ordered = [
      '3.0.0-beta',
      '3.0.0-beta-9',
      '3.0.0-beta-12',
      '3.0.0',
      '3.0.1-beta-1',
      '3.0.1',
      '3.10.0',
    ];
    expect([...ordered].reverse().sort(compareVersions)).toEqual(ordered);
  });

  const tags = ['v3.0.0', 'v3.0.0-beta-12', 'nightly'];

  test('releases only a version newer than every tag', () => {
    expect(shouldRelease('3.0.1-beta-1', tags)).toBe(true);
    expect(shouldRelease('3.0.1', tags)).toBe(true);
    expect(shouldRelease('3.0.0', tags)).toBe(false);
  });

  test('numbers a bare beta after the betas already released', () => {
    expect(numberBeta('3.0.0-beta', ['v3.0.0-beta'])).toBe('3.0.0-beta-001');
    expect(numberBeta('v3.0.0-beta', ['v3.0.0-beta-001', 'v3.0.0-beta-12'])).toBe('3.0.0-beta-013');
    expect(numberBeta('3.0.1', [])).toBe('3.0.1');
    expect(numberBeta('3.0.0-beta-7', [])).toBe('3.0.0-beta-7');
    expect(shouldRelease('3.0.0-beta-001', ['v3.0.0-beta'])).toBe(true);
  });

  test('refuses to go back, reuse a version or take a malformed one', () => {
    for (const version of ['2.9.0', '3.0.0-beta-12', '3.0.0-beta-13', 'v3.0.1', '3.1']) {
      expect(() => shouldRelease(version, tags), version).toThrow();
    }
  });
});
