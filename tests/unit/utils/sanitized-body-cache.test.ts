import { describe, expect, test } from 'bun:test';
import { createSanitizedBodyCache, sanitizedBodyKey } from '@/utils/email/sanitized-body-cache.js';

describe('sanitized body memo', () => {
  test('returns a memoized body and keeps the most recently used ones', () => {
    const cache = createSanitizedBodyCache(2);
    cache.syncRevision(1);
    cache.set('a', '<p>a</p>');
    cache.set('b', '<p>b</p>');
    // Touch "a" so "b" becomes the eviction candidate.
    expect(cache.get('a')).toBe('<p>a</p>');
    cache.set('c', '<p>c</p>');
    expect(cache.get('a')).toBe('<p>a</p>');
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('c')).toBe('<p>c</p>');
    expect(cache.size()).toBe(2);
  });

  test('a settings change drops every memoized body', () => {
    const cache = createSanitizedBodyCache();
    cache.syncRevision(7);
    cache.set('a', '<p>a</p>');
    cache.syncRevision(7);
    expect(cache.get('a')).toBe('<p>a</p>');
    cache.syncRevision(8);
    expect(cache.get('a')).toBeUndefined();
  });

  test('the key changes for every input that changes the sanitized output', () => {
    const base = {
      id: 'm1',
      receivedAt: 1_700_000_000,
      html: '<p>x</p>',
      allowImages: false,
      darkMode: false,
      settingsRevision: 1,
    };
    const key = sanitizedBodyKey(base);
    expect(key).toBe(sanitizedBodyKey({ ...base }));
    for (const change of [
      { id: 'm2' },
      { receivedAt: 1_700_000_001 },
      { html: '<p>xx</p>' },
      { html: '<p>y</p>' },
      { allowImages: true },
      { darkMode: true },
      { settingsRevision: 2 },
    ]) {
      expect(sanitizedBodyKey({ ...base, ...change })).not.toBe(key);
    }
  });
  test('retained source and output obey the byte ceiling; oversized bodies remain renderable but uncached', () => {
    const cache = createSanitizedBodyCache(40, 32);
    cache.set('a', 'small');
    cache.set('b', 'x'.repeat(100));
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe('small');
    cache.set('c', 'y'.repeat(10));
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBe('y'.repeat(10));
  });
});
