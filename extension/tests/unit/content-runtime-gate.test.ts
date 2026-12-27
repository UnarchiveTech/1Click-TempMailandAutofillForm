import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { needsAutofillRuntime } from '@/entrypoints/content/content-frame-gate.js';
import { cleanupDom, setupDom } from './helpers/svelte-harness.js';

beforeEach(() => {
  setupDom();
  cleanupDom();
});
afterAll(cleanupDom);

describe('autofill runtime gate', () => {
  test.each([
    '<form><input type="search"></form>',
    '<input type="checkbox"><input type="submit">',
    '<form><input name="q" type="text"></form>',
    '<input role="searchbox" type="text">',
  ])('does not load for %s', (html) => {
    document.body.innerHTML = html;
    expect(needsAutofillRuntime()).toBe(false);
  });

  test.each([
    '<input type="email">',
    '<input type="password">',
    '<input autocomplete="one-time-code">',
    '<input name="first_name">',
  ])('loads for %s', (html) => {
    document.body.innerHTML = html;
    expect(needsAutofillRuntime()).toBe(true);
  });
});
