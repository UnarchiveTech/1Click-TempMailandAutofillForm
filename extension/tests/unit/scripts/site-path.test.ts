import { describe, expect, test } from 'bun:test';
import { demoRedirects, previousSiteSlugs, siteSlug } from '../../../../scripts/lib/site-path';

describe('site deployment slug', () => {
  test('accepts a simple custom slug', () => {
    expect(siteSlug('mail-v2')).toBe('mail-v2');
  });

  test('rejects paths, markup and malformed slugs', () => {
    for (const value of ['../mail', '/mail', 'mail/', 'Mail', 'mail--v2', 'a?b', '']) {
      expect(() => siteSlug(value)).toThrow();
    }
  });

  test('redirects known and configured previous slugs without loops', () => {
    const previous = previousSiteSlugs('future-mail', 'earlier-mail,1click');
    expect(previous).toEqual(['1click', 'temp-mail', 'earlier-mail']);
    expect(demoRedirects('future-mail', previous)).toContain(
      '/temp-mail/* /future-mail/:splat 301'
    );
    expect(previousSiteSlugs('temp-mail', '')).toEqual(['1click']);
    expect(() => previousSiteSlugs('future-mail', '../escape')).toThrow();
  });
});
