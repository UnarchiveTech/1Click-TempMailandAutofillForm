import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import {
  AUTH_PROBE_DEEP_SCAN_INTERVAL,
  hasAuthOrFormSurface,
  hasAuthOrFormSurfaceDeep,
} from '@/entrypoints/content/index.js';

// The form-watch bail ladder itself (miss counter, deep pass, idle-gate bypass)
// is closed over in startContentRuntime() and is NOT covered here; only the two
// surface probes it is built from are.

let dom: JSDOM;

beforeEach(() => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://example.com/',
  });
  Object.defineProperty(globalThis, 'document', {
    value: dom.window.document,
    configurable: true,
    writable: true,
  });
});

afterAll(() => {
  dom?.window?.close?.();
});

describe('form-watch idle bail', () => {
  test('deep-scan interval amortizes shadow-root recovery to ~60s at 4s ticks', () => {
    // 15 misses × 4s tick = 60s worst-case discovery for shadow-hosted auth
    // surfaces invisible to the light-DOM probe.
    expect(AUTH_PROBE_DEEP_SCAN_INTERVAL).toBe(15);
  });

  test('empty body has no surface - the tick may bail', () => {
    expect(hasAuthOrFormSurface()).toBe(false);
  });

  test('a bare form without auth inputs still counts (soundness vs hasAuthSurface)', () => {
    dom.window.document.body.innerHTML = '<form><button>Go</button></form>';
    expect(hasAuthOrFormSurface()).toBe(true);
  });

  test('a text-typed email input without a form still counts (soundness vs hasAuthSurface)', () => {
    // findSignupForm(30)'s fallback tier acts on email-signal text inputs;
    // hasAuthSurface()'s type-based selector misses this page, the probe must not.
    dom.window.document.body.innerHTML = '<input type="text" name="email">';
    expect(hasAuthOrFormSurface()).toBe(true);
  });

  test('select and textarea count as fillable surfaces', () => {
    dom.window.document.body.innerHTML = '<select><option>1</option></select>';
    expect(hasAuthOrFormSurface()).toBe(true);
    dom.window.document.body.innerHTML = '<textarea></textarea>';
    expect(hasAuthOrFormSurface()).toBe(true);
  });

  test('a shadow-hosted form is missed by the probe and found by the deep check', () => {
    const host = dom.window.document.createElement('div');
    dom.window.document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    expect(hasAuthOrFormSurfaceDeep()).toBe(false);
    shadow.innerHTML = '<form><input type="email"></form>';
    expect(hasAuthOrFormSurface()).toBe(false);
    expect(hasAuthOrFormSurfaceDeep()).toBe(true);
  });

  test('fail-open: a throwing querySelector keeps the loop enabled', () => {
    const original = globalThis.document;
    Object.defineProperty(globalThis, 'document', {
      value: {
        querySelector: () => {
          throw new Error('hostile frame');
        },
      },
      configurable: true,
      writable: true,
    });
    try {
      expect(hasAuthOrFormSurface()).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'document', {
        value: original,
        configurable: true,
        writable: true,
      });
    }
  });
});
