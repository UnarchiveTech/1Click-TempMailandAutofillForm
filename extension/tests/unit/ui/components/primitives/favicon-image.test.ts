/**
 * DOM-level regression tests for the FaviconImage anti-flash fix.
 *
 * Bug: the component resolved the cached favicon through async
 * browser.storage.local reads inside its $effect, so the letter Avatar always
 * painted first and swapped to the favicon a frame+ later - a visible
 * avatar→favicon flash on every mailbox open.
 *
 * Fix under test: a warm in-memory mirror (favicon.ts) lets the component
 * resolve a cached icon SYNCHRONOUSLY, and for cached icons the letter avatar
 * is not rendered at all (data: URLs are instant or broken - a placeholder
 * behind them only re-introduces a flash). Uncached network chains must keep
 * showing the letter avatar while the img loads.
 */
import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});
// FaviconImage + the real favicon.ts touch browser.storage in module scope and
// effects - stub before the harness compiles/imports anything.
const storage: Record<string, unknown> = {};
const requests: string[] = [];
let iconHost = '';
let brokenIconHost = '';
let googleIconDomain = '';
let heldFetch: Promise<void> | null = null;
const fakeBrowser = {
  runtime: {
    id: 'test-ext',
    sendMessage: async (message: { url?: string }) => {
      const url = message.url || '';
      requests.push(url);
      if (heldFetch) await heldFetch;
      if (url && new URL(url).hostname === brokenIconHost) {
        return { success: true, base64: 'YnJva2Vu', contentType: 'image/png', hash: 'broken-icon' };
      }
      return url &&
        new URL(url).hostname === iconHost &&
        (iconHost !== 't0.gstatic.com' ||
          new URL(url).searchParams.get('url') === `https://${googleIconDomain}`)
        ? {
            success: true,
            base64: 'iVBORw0KGgoAAAANSUhEUg==',
            contentType: 'image/png',
            hash: 'real-icon',
          }
        : { success: false };
    },
  },
  storage: {
    local: {
      get: async (keys?: string | string[] | null) => {
        if (keys === null || keys === undefined) return { ...storage };
        const arr = Array.isArray(keys) ? keys : [keys];
        const out: Record<string, unknown> = {};
        for (const k of arr) if (k in storage) out[k] = storage[k];
        return out;
      },
      set: async (items: Record<string, unknown>) => Object.assign(storage, items),
      remove: async (keys: string | string[]) => {
        const arr = Array.isArray(keys) ? keys : [keys];
        for (const k of arr) delete storage[k];
      },
      getBytesInUse: async () => 0,
    },
    onChanged: { addListener: () => {} },
  },
};
mock.module('wxt/browser', () => ({ browser: fakeBrowser }));

const { renderComponent, unmountComponent, cleanupDom, setupDom } =
  await import('../../../helpers/svelte-harness.js');

// Import the favicon module through the SAME resolution the compiled component
// uses (the harness rewrites `@/utils/ui/favicon.js` to this file URL), so the
// mirror warmed here is the very instance the component reads.
const ROOT = resolve(import.meta.dirname, '../../../../..');
const faviconUrl = pathToFileURL(join(ROOT, 'src/utils/ui/favicon.js')).href;
const favicon = (await import(faviconUrl)) as typeof import('@/utils/ui/favicon');

const DATA_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';

beforeEach(() => {
  cleanupDom();
  for (const k of Object.keys(storage)) delete storage[k];
  favicon.__resetFaviconMemoryMirrorForTests();
  requests.length = 0;
  iconHost = '';
  brokenIconHost = '';
  googleIconDomain = '';
  heldFetch = null;
});

describe('FaviconImage (DOM, anti-flash)', () => {
  test('a response that cannot decode advances to the next fallback', async () => {
    setupDom();
    const prototype = window.HTMLImageElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'decode');
    Object.defineProperty(prototype, 'decode', {
      configurable: true,
      async value(this: HTMLImageElement) {
        if (this.src.endsWith('YnJva2Vu')) throw new Error('Unreadable image');
      },
    });
    try {
      brokenIconHost = 'inbox.foxnews.com';
      iconHost = 'www.foxnews.com';
      const { target, instance } = await renderComponent(
        'src/ui/components/primitives/FaviconImage.svelte',
        {
          domain: 'inbox.foxnews.com',
          size: 'row',
        }
      );
      try {
        for (let i = 0; i < 100 && !target.querySelector('img'); i++) await Bun.sleep(5);
        expect(target.querySelector('img')?.getAttribute('src')).toBe(DATA_ICON);
        expect(requests[requests.length - 1]).toBe('https://www.foxnews.com/favicon.ico');
      } finally {
        await unmountComponent(instance);
      }
    } finally {
      if (descriptor) Object.defineProperty(prototype, 'decode', descriptor);
      else Reflect.deleteProperty(prototype, 'decode');
    }
  });
  test('unmounting an unfinished lookup does not cache a failure', async () => {
    let release!: () => void;
    heldFetch = new Promise<void>((resolve) => {
      release = resolve;
    });
    const rendered = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
      domain: 'cancelled.example.test',
      size: 'row',
    });
    for (let i = 0; i < 100 && !requests.length; i++)
      await new Promise((resolve) => setTimeout(resolve, 1));
    expect(requests).toHaveLength(1);
    await unmountComponent(rendered.instance);
    release();
    heldFetch = null;
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await favicon.hasRecentFaviconError('cancelled.example.test')).toBe(false);
    expect(requests).toHaveLength(1);
  });
  test('completed cold misses back off across remounts and retry after expiry', async () => {
    const fail = async () => {
      let finished!: () => void;
      const done = new Promise<void>((resolve) => {
        finished = resolve;
      });
      const rendered = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
        domain: 'missing.example.test',
        size: 'row',
        onError: () => finished(),
      });
      await done;
      await unmountComponent(rendered.instance);
    };
    await fail();
    const initialRequests = requests.length;
    expect(initialRequests).toBeGreaterThan(0);
    expect(await favicon.hasRecentFaviconError('missing.example.test')).toBe(true);
    const again = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
      domain: 'missing.example.test',
      size: 'row',
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(requests).toHaveLength(initialRequests);
    expect(again.target.querySelector('span')).not.toBeNull();
    await unmountComponent(again.instance);
    const cache = storage[favicon.FAVICON_ERROR_CACHE_KEY] as Record<string, { timestamp: number }>;
    cache['missing.example.test'].timestamp = Date.now() - favicon.CACHE_DURATION - 1;
    await fail();
    expect(requests.length).toBeGreaterThan(initialRequests);
  });
  test('a corrupt positive cache entry respects failure backoff across remounts', async () => {
    const domain = 'corrupt.test';
    const corrupt = 'data:image/png;base64,YnJva2Vu';
    storage[favicon.FAVICON_CACHE_KEY] = {
      [domain]: {
        timestamp: Date.now(),
        resolutionVersion: favicon.FAVICON_RESOLUTION_VERSION,
        url: corrupt,
      },
    };
    await favicon.setFaviconCacheError(domain);
    await favicon.warmFaviconMemoryMirror();
    const props = { domain, size: 'row' };
    const first = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', props);
    try {
      const img = first.target.querySelector('img');
      expect(img?.getAttribute('src')).toBe(corrupt);
      img?.dispatchEvent(new window.Event('error'));
      for (let i = 0; i < 100 && (await favicon.getCachedFaviconUrl(domain)); i++) {
        await Bun.sleep(5);
      }
      expect(await favicon.getCachedFaviconUrl(domain)).toBeFalsy();
      expect(await favicon.hasRecentFaviconError(domain)).toBe(true);
    } finally {
      await unmountComponent(first.instance);
    }
    const second = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', props);
    try {
      await Bun.sleep(10);
      expect(second.target.querySelector('img')).toBeNull();
      expect(second.target.querySelector('span')).not.toBeNull();
      expect(requests).toHaveLength(0);
    } finally {
      await unmountComponent(second.instance);
    }
  });
  for (const host of ['www.foxnews.com', 't0.gstatic.com']) {
    test(`subdomain fallback reaches ${host} through the guarded bridge`, async () => {
      iconHost = host;
      googleIconDomain = 'foxnews.com';
      const { target } = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
        email: 'email@inbox2.foxnews.com',
        size: 'row',
      });
      for (let i = 0; i < 100 && !target.querySelector('img'); i++)
        await new Promise((resolve) => setTimeout(resolve, 5));
      expect(target.querySelector('img')?.getAttribute('src')).toBe(DATA_ICON);
      expect(requests.slice(0, 4)).toEqual([
        'https://inbox2.foxnews.com/favicon.ico',
        favicon.getGoogleFaviconUrl('inbox2.foxnews.com', 36),
        'https://foxnews.com/favicon.ico',
        'https://www.foxnews.com/favicon.ico',
      ]);
      if (host === 't0.gstatic.com')
        expect(new URL(requests[4]).searchParams.get('url')).toBe('https://foxnews.com');
      else expect(requests).toHaveLength(4);
      expect(
        (storage[favicon.FAVICON_CACHE_KEY] as Record<string, unknown>)['inbox2.foxnews.com']
      ).toBeDefined();
    });
  }
  test('a parent cache cannot hide the distinct subdomain icon', async () => {
    const parentIcon = 'data:image/png;base64,cGFyZW50';
    await favicon.setFaviconCacheSuccess('google.com', parentIcon);
    iconHost = 't0.gstatic.com';
    googleIconDomain = 'gemini.google.com';
    const { target } = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
      domain: 'gemini.google.com',
      size: 'row',
    });
    for (let i = 0; i < 100 && !target.querySelector('img'); i++)
      await new Promise((resolve) => setTimeout(resolve, 5));
    expect(target.querySelector('img')?.getAttribute('src')).toBe(DATA_ICON);
    expect(requests).toEqual([
      'https://gemini.google.com/favicon.ico',
      favicon.getGoogleFaviconUrl('gemini.google.com', 36),
    ]);
    expect(await favicon.getCachedFaviconUrl('google.com')).toBe(parentIcon);
    expect(await favicon.getCachedFaviconUrl('gemini.google.com')).toBe(DATA_ICON);
  });
  test('cached favicon: img mounts with NO letter avatar behind it (no flash)', async () => {
    storage[favicon.FAVICON_CACHE_KEY] = {
      'cached.test': {
        timestamp: Date.now(),
        resolutionVersion: favicon.FAVICON_RESOLUTION_VERSION,
        url: DATA_ICON,
      },
    };
    await favicon.warmFaviconMemoryMirror();

    const { target } = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
      email: 'someone@cached.test',
      size: 32,
    });

    const img = target.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe(DATA_ICON);
    expect(img?.classList.contains('opacity-0')).toBe(false);
    // The regression: a letter Avatar (shell div + span) must not render
    // underneath/before the cached icon - that is the visible flash.
    expect(target.querySelector('span')).toBeNull();
  });

  test('uncached domain: letter avatar still shows while the network chain runs', async () => {
    const { target } = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
      email: 'someone@cold.test',
      size: 32,
    });

    // No cache anywhere → component falls through to the network chain and
    // keeps the letter avatar visible until something loads.
    expect(target.querySelector('span')).not.toBeNull();
    expect(target.textContent).toContain('?');
  });

  test('cached icon still wins after the mirror warms mid-session (write coherence)', async () => {
    // Component renders cold first - mirror empty.
    const first = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
      email: 'late.test',
      domain: 'late.test',
      size: 32,
    });
    expect(first.target.querySelector('span')).not.toBeNull();

    // A fetch success lands (as the background chain would) → mirror updated.
    await favicon.setFaviconCacheSuccess('late.test', DATA_ICON);

    const second = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
      email: 'late.test',
      domain: 'late.test',
      size: 32,
    });
    const img = second.target.querySelector('img');
    expect(img?.getAttribute('src')).toBe(DATA_ICON);
    expect(second.target.querySelector('span')).toBeNull();
  });

  test('favourites=false (enabled=false): letter avatar only, no img ever', async () => {
    storage[favicon.FAVICON_CACHE_KEY] = {
      'disabled.test': {
        timestamp: Date.now(),
        resolutionVersion: favicon.FAVICON_RESOLUTION_VERSION,
        url: DATA_ICON,
      },
    };
    await favicon.warmFaviconMemoryMirror();

    const { target } = await renderComponent('src/ui/components/primitives/FaviconImage.svelte', {
      email: 'someone@disabled.test',
      enabled: false,
      size: 32,
    });

    expect(target.querySelector('img')).toBeNull();
    expect(target.querySelector('span')).not.toBeNull();
  });
});
