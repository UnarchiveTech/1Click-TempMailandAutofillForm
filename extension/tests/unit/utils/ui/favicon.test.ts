import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});
// ── Mock the 'wxt/browser' module BEFORE importing favicon ──────────────────
// favicon.ts (and its transitive deps: logger.ts, storageMonitor.ts) import
// { browser } from 'wxt/browser'. In Bun's test runner there is no extension
// context, so that module resolves to undefined. We use mock.module() to
// intercept the module resolution and provide an in-memory storage mock.
// A dynamic `await import()` ensures the mock is registered before favicon.ts
// is loaded (ES module static imports are hoisted above mock.module calls).

const storageStore: Record<string, unknown> = {};

mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (keys?: string | string[] | null) => {
          if (keys === null || keys === undefined) return { ...storageStore };
          const keyArr = Array.isArray(keys) ? keys : [keys];
          const result: Record<string, unknown> = {};
          for (const k of keyArr) {
            if (k in storageStore) result[k] = structuredClone(storageStore[k]);
          }
          return result;
        },
        set: async (items: Record<string, unknown>) => {
          Object.assign(storageStore, items);
        },
        remove: async (keys: string | string[]) => {
          const keyArr = Array.isArray(keys) ? keys : [keys];
          for (const k of keyArr) delete storageStore[k];
        },
        getBytesInUse: async () => 0,
      },
      onChanged: {
        addListener: () => {},
      },
    },
    runtime: {
      sendMessage: async () => ({ success: false }),
    },
  },
}));

// ── Dynamic import AFTER mock.module is registered ──────────────────────────

const {
  CACHE_DURATION,
  FAVICON_RESOLUTION_VERSION,
  FAVICON_CACHE_KEY,
  GOOGLE_DEFAULT_HASH,
  __resetFaviconMemoryMirrorForTests,
  clearFaviconCache,
  getCachedFaviconUrl,
  getDomainFromEmail,
  getFaviconCache,
  getFaviconCacheStats,
  getFaviconErrorCache,
  getFaviconRequestUrl,
  getFaviconCandidates,
  getGoogleFaviconUrl,
  getStrippedDomain,
  peekCachedFaviconEntrySync,
  resolveFaviconEntryUrl,
  setFaviconCacheSuccess,
  setFaviconCacheError,
  hasRecentFaviconError,
  warmFaviconMemoryMirror,
} = await import('@/utils/ui/favicon');
const { getRootDomain } = await import('@/utils/security/root-domain');

test('concurrent cache results preserve every domain and remove only the recovered error', async () => {
  const domains = ['one.test', 'two.test', 'three.test', 'four.test'];
  await Promise.all(domains.map((domain) => setFaviconCacheError(domain)));
  for (const domain of domains) expect(await hasRecentFaviconError(domain)).toBe(true);
  await Promise.all(
    domains
      .slice(0, 3)
      .map((domain) => setFaviconCacheSuccess(domain, 'data:image/png;base64,eA=='))
  );
  for (const domain of domains.slice(0, 3)) {
    expect(await getCachedFaviconUrl(domain)).toBe('data:image/png;base64,eA==');
    expect(await hasRecentFaviconError(domain)).toBe(false);
  }
  expect(await hasRecentFaviconError('four.test')).toBe(true);
});

beforeEach(() => {
  for (const key of Object.keys(storageStore)) delete storageStore[key];
  // The mirror memoizes across lookups - reset it alongside the storage mock
  // so every test starts cold.
  __resetFaviconMemoryMirrorForTests();
});

// ── getDomainFromEmail ──────────────────────────────────────────────────────

describe('getDomainFromEmail', () => {
  test('old failed chains retry, while failures of the current chain retain their backoff', async () => {
    storageStore.favicon_error_cache = { 'foxnews.com': { timestamp: Date.now() } };
    expect(await hasRecentFaviconError('foxnews.com')).toBe(false);
    await setFaviconCacheError('foxnews.com');
    expect(await hasRecentFaviconError('foxnews.com')).toBe(true);
  });
  test('extracts domain from email address', () => {
    expect(getDomainFromEmail('user@example.com')).toBe('example.com');
  });

  test('handles subdomains', () => {
    expect(getDomainFromEmail('user@mail.example.com')).toBe('mail.example.com');
  });

  test('extracts a normalized domain from a display-name From header', () => {
    expect(getDomainFromEmail('Security Team <sender@MAIL.Example.com>')).toBe('mail.example.com');
  });

  test('returns empty string for invalid email', () => {
    expect(getDomainFromEmail('no-at-sign')).toBe('');
  });

  test('handles single @ sign', () => {
    expect(getDomainFromEmail('@domain.com')).toBe('domain.com');
  });
});

// ── getRootDomain ───────────────────────────────────────────────────────────

describe('getRootDomain', () => {
  test('returns two-part domain as-is', () => {
    expect(getRootDomain('example.com')).toBe('example.com');
  });

  test('returns two-part domain for simple domain', () => {
    expect(getRootDomain('google.com')).toBe('google.com');
  });

  test('handles multi-level TLDs like .co.uk', () => {
    expect(getRootDomain('example.co.uk')).toBe('example.co.uk');
  });

  test('handles subdomain with multi-level TLD', () => {
    expect(getRootDomain('www.example.co.uk')).toBe('example.co.uk');
  });

  test('handles deep subdomain with multi-level TLD', () => {
    expect(getRootDomain('mail.sub.example.co.uk')).toBe('example.co.uk');
  });

  test('handles non-multi-level TLD', () => {
    expect(getRootDomain('www.example.com')).toBe('example.com');
  });

  test('handles common subdomains with multi-level TLD', () => {
    expect(getRootDomain('mail.example.co.uk')).toBe('example.co.uk');
    expect(getRootDomain('api.example.com')).toBe('example.com');
    expect(getRootDomain('blog.example.org')).toBe('example.org');
  });

  test('handles domain with dash in subdomain', () => {
    expect(getRootDomain('my-site.example.co.uk')).toBe('example.co.uk');
  });

  test('handles domain with dash in root domain', () => {
    expect(getRootDomain('my-shop.co.uk')).toBe('my-shop.co.uk');
    expect(getRootDomain('foo-bar.com.br')).toBe('foo-bar.com.br');
  });

  test('handles .com.br and .co.jp TLDs', () => {
    expect(getRootDomain('example.com.br')).toBe('example.com.br');
    expect(getRootDomain('www.example.com.br')).toBe('example.com.br');
    expect(getRootDomain('example.co.jp')).toBe('example.co.jp');
    expect(getRootDomain('www.example.co.jp')).toBe('example.co.jp');
  });

  test('handles .com.au TLD', () => {
    expect(getRootDomain('example.com.au')).toBe('example.com.au');
    expect(getRootDomain('www.example.com.au')).toBe('example.com.au');
  });

  test('handles .gov.uk TLD', () => {
    expect(getRootDomain('service.gov.uk')).toBe('service.gov.uk');
  });
});

// ── getStrippedDomain ───────────────────────────────────────────────────────

describe('getStrippedDomain', () => {
  test('valid full-host icons survive fallback upgrades and restored cache records', () => {
    expect(
      resolveFaviconEntryUrl({
        timestamp: Date.now(),
        resolutionVersion: 3,
        url: 'data:image/png;base64,YQ==',
      })
    ).toBe('data:image/png;base64,YQ==');
  });
  test('strips dash and preceding word', () => {
    expect(getStrippedDomain('email-staples.co.uk')).toBe('staples.co.uk');
  });

  test('returns domain as-is if no dash', () => {
    expect(getStrippedDomain('example.com')).toBe('example.com');
  });

  test('does not strip arbitrary subdomain text or personal mail providers', () => {
    for (const host of [
      'a-b-c.example.com',
      'mail.example.com',
      'gmail.com',
      'hotmail.co.uk',
      'protonmail.com',
      '127.0.0.1',
    ])
      expect(getStrippedDomain(host)).toBe(host);
  });
  test('removes mail only from the registrable label while preserving the suffix', () => {
    expect(getStrippedDomain('redditmail.com')).toBe('reddit.com');
    expect(getStrippedDomain('mail-abc.com')).toBe('abc.com');
    expect(getStrippedDomain('inbox.redditmail.co.uk')).toBe('reddit.co.uk');
    expect(getStrippedDomain('mail.com')).toBe('mail.com');
  });
  test('exact-host Google lookup precedes every root-domain fallback', () => {
    expect(getFaviconCandidates('gemini.google.com').map((item) => item.url)).toEqual([
      getFaviconRequestUrl('gemini.google.com'),
      getGoogleFaviconUrl('gemini.google.com'),
      getFaviconRequestUrl('google.com'),
      getFaviconRequestUrl('www.google.com'),
      getGoogleFaviconUrl('google.com'),
    ]);
  });
  test('mail-removal is tried after original-host options, without duplicate requests', () => {
    const urls = getFaviconCandidates('redditmail.com').map((item) => item.url);
    expect(urls).toEqual([
      getFaviconRequestUrl('redditmail.com'),
      getGoogleFaviconUrl('redditmail.com'),
      getFaviconRequestUrl('www.redditmail.com'),
      getFaviconRequestUrl('reddit.com'),
      getFaviconRequestUrl('www.reddit.com'),
      getGoogleFaviconUrl('reddit.com'),
    ]);
    expect(new Set(urls).size).toBe(urls.length);
  });
});

// ── URL Builders ────────────────────────────────────────────────────────────

describe('getFaviconRequestUrl', () => {
  test('builds favicon URL for domain', () => {
    expect(getFaviconRequestUrl('example.com')).toBe('https://example.com/favicon.ico');
  });

  test('returns empty string for empty domain', () => {
    expect(getFaviconRequestUrl('')).toBe('');
  });
});

describe('getGoogleFaviconUrl', () => {
  test('builds Google favicon API URL with default size', () => {
    const url = getGoogleFaviconUrl('example.com');
    expect(new URL(url).origin).toBe('https://t0.gstatic.com');
    expect(new URL(url).searchParams.get('size')).toBe('32');
    expect(new URL(url).searchParams.get('url')).toBe('https://example.com');
  });

  test('builds Google favicon API URL with custom size', () => {
    const url = getGoogleFaviconUrl('example.com', 64);
    expect(new URL(url).searchParams.get('size')).toBe('64');
  });

  test('encodes a domain as one query value', () => {
    const url = new URL(getGoogleFaviconUrl('example.com&x=1'));
    expect(url.searchParams.get('url')).toBe('https://example.com&x=1');
    expect(url.searchParams.get('x')).toBeNull();
  });
});

// ── Cache functions (browser.storage.local-based) ───────────────────────────

describe('favicon cache', () => {
  test('getFaviconCache returns empty object when storage is empty', async () => {
    const cache = await getFaviconCache();
    expect(typeof cache).toBe('object');
    expect(Object.keys(cache).length).toBe(0);
  });

  test('getFaviconErrorCache returns empty object when storage is empty', async () => {
    const cache = await getFaviconErrorCache();
    expect(typeof cache).toBe('object');
    expect(Object.keys(cache).length).toBe(0);
  });

  test('getFaviconCache returns parsed data from storage', async () => {
    const testData = {
      'example.com': { timestamp: Date.now(), url: 'https://example.com/favicon.ico' },
    };
    storageStore[FAVICON_CACHE_KEY] = testData;
    const cache = await getFaviconCache();
    expect(cache['example.com']).toBeDefined();
    expect(cache['example.com'].url).toBe('https://example.com/favicon.ico');
  });

  test('getFaviconCache returns empty object when key is absent', async () => {
    // No data set for FAVICON_CACHE_KEY - should return {} not throw
    const cache = await getFaviconCache();
    expect(typeof cache).toBe('object');
    expect(Object.keys(cache).length).toBe(0);
  });

  test('getFaviconCacheStats returns count and size when empty', async () => {
    const stats = await getFaviconCacheStats();
    expect(stats.count).toBe(0);
    // JSON.stringify({}) === '{}' which is 2 characters
    expect(stats.sizeBytes).toBe(2);
  });

  test('getFaviconCacheStats returns correct count for cached entries', async () => {
    const testData = {
      'a.com': { timestamp: 1, url: 'a' },
      'b.com': { timestamp: 2, url: 'b' },
      'c.com': { timestamp: 3, url: 'c' },
    };
    storageStore[FAVICON_CACHE_KEY] = testData;
    const stats = await getFaviconCacheStats();
    expect(stats.count).toBe(3);
    expect(stats.sizeBytes).toBeGreaterThan(0);
  });
});

// ── Constants ───────────────────────────────────────────────────────────────

describe('favicon constants', () => {
  test('CACHE_DURATION is 24 hours in ms', () => {
    expect(CACHE_DURATION).toBe(24 * 60 * 60 * 1000);
  });

  test('GOOGLE_DEFAULT_HASH is a SHA-256 hex string', () => {
    expect(GOOGLE_DEFAULT_HASH).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ── Warm in-memory mirror (anti-flash fast path) ────────────────────────

describe('favicon memory mirror', () => {
  test('peek returns undefined before hydration, the entry after warm', async () => {
    expect(peekCachedFaviconEntrySync('warm.test')).toBeUndefined();

    storageStore[FAVICON_CACHE_KEY] = {
      'warm.test': { timestamp: Date.now(), url: 'https://warm.test/favicon.ico' },
    };
    await warmFaviconMemoryMirror();

    const entry = peekCachedFaviconEntrySync('warm.test');
    expect(entry?.url).toBe('https://warm.test/favicon.ico');
  });

  test('mirror is an exact copy including stale-while-revalidate entries', async () => {
    storageStore[FAVICON_CACHE_KEY] = {
      'fresh.test': { timestamp: Date.now(), url: 'u-fresh' },
      'stale.test': { timestamp: Date.now() - CACHE_DURATION - 60_000, url: 'u-stale' },
    };
    await warmFaviconMemoryMirror();

    expect(peekCachedFaviconEntrySync('fresh.test')?.url).toBe('u-fresh');
    // Stale entries MUST survive hydration - consumers own the freshness
    // decision (stale-while-revalidate keeps the old icon visible while it
    // refreshes; dropping aged entries here would blank them).
    expect(peekCachedFaviconEntrySync('stale.test')?.url).toBe('u-stale');
  });

  test('getCachedFaviconUrl rejects a legacy remote URL from the sync mirror', async () => {
    storageStore[FAVICON_CACHE_KEY] = {
      'sync.test': { timestamp: Date.now(), url: 'https://sync.test/favicon.ico' },
    };
    await warmFaviconMemoryMirror();

    expect(await getCachedFaviconUrl('sync.test')).toBeNull();
  });

  test('webp-only entries resolve through the mirror (no url field)', async () => {
    storageStore[FAVICON_CACHE_KEY] = {
      'webp.test': {
        timestamp: Date.now(),
        resolutionVersion: FAVICON_RESOLUTION_VERSION,
        webpDataUrl: 'data:image/webp;base64,xx',
      },
    };
    await warmFaviconMemoryMirror();

    expect(await getCachedFaviconUrl('webp.test')).toBe('data:image/webp;base64,xx');
  });

  test('setFaviconCacheSuccess updates the mirror for the next component without re-warm', async () => {
    await warmFaviconMemoryMirror();
    expect(peekCachedFaviconEntrySync('live.test')).toBeUndefined();

    await setFaviconCacheSuccess('live.test', 'https://live.test/favicon.ico');

    // The write path must keep the mirror coherent synchronously - a mailbox
    // row rendered right after a fetch success must not miss the entry.
    expect(peekCachedFaviconEntrySync('live.test')?.url).toBe('https://live.test/favicon.ico');
  });

  test('clearFaviconCache removes the entry from the mirror too', async () => {
    storageStore[FAVICON_CACHE_KEY] = {
      'gone.test': { timestamp: Date.now(), url: 'u-gone' },
    };
    await warmFaviconMemoryMirror();
    expect(peekCachedFaviconEntrySync('gone.test')).toBeDefined();

    await clearFaviconCache('gone.test');

    expect(peekCachedFaviconEntrySync('gone.test')).toBeUndefined();
  });

  test('resolveFaviconEntryUrl prefers webpDataUrl over url and handles absence', () => {
    expect(
      resolveFaviconEntryUrl({
        timestamp: 1,
        resolutionVersion: FAVICON_RESOLUTION_VERSION,
        webpDataUrl: 'data:image/webp;base64,xx',
        url: 'data:image/png;base64,yy',
      })
    ).toBe('data:image/webp;base64,xx');
    // Legacy root-shared cache entries cannot establish the original host's icon.
    expect(
      resolveFaviconEntryUrl({ timestamp: Date.now(), url: 'data:image/png;base64,old' })
    ).toBeNull();
    expect(
      resolveFaviconEntryUrl({ timestamp: 1, url: 'https://legacy.test/favicon.ico' })
    ).toBeNull();
    expect(resolveFaviconEntryUrl({ timestamp: 1 })).toBeNull();
    expect(resolveFaviconEntryUrl(undefined)).toBeNull();
  });
});

test('a success write keeps aged icons and refuses oversized ones', async () => {
  storageStore.favicon_success_cache = {
    'old.test': { timestamp: 1, resolutionVersion: 4, url: 'data:image/png;base64,eA==' },
  };
  await setFaviconCacheSuccess('new.test', 'data:image/png;base64,eA==');
  await setFaviconCacheSuccess('huge.test', `data:image/png;base64,${'a'.repeat(70_000)}`);
  expect(Object.keys(await getFaviconCache()).sort()).toEqual(['new.test', 'old.test']);
});
