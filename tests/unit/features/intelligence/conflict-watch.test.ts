import { afterAll, expect, mock, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { classifyConflictText } from '@/features/intelligence/conflict-regexes.js';

const sent: string[] = [];
mock.module('@/utils/content/content-bg-bridge.js', () => ({
  createFreshAddressViaBg: async () => null,
  testConflictTextViaBg: async (text: string) => {
    sent.push(text);
    return classifyConflictText(text);
  },
}));

const dom = new JSDOM('<!doctype html><body></body>');
Object.assign(globalThis, {
  document: dom.window.document,
  HTMLInputElement: dom.window.HTMLInputElement,
});
Object.defineProperty(dom.window.HTMLElement.prototype, 'getBoundingClientRect', {
  value: () => ({ width: 100, height: 20 }),
});
const { pageShowsEmailConflict } = await import('@/features/intelligence/conflict-watch.js');

afterAll(() => {
  mock.restore();
  dom.window.close();
});

test('a password hint is not an email conflict, a rejected address is', async () => {
  document.body.innerHTML = '<p>Spaces are not allowed</p>';
  expect(await pageShowsEmailConflict()).toBe(false);
  expect(sent).toEqual([]);
  document.body.innerHTML = '<p role="alert">This email is already taken</p>';
  expect(await pageShowsEmailConflict()).toBe(true);
});

test('warnings already on the page before the fill are not a conflict', async () => {
  const { snapshotConflictText, watchEmailConflict } = await import(
    '@/features/intelligence/conflict-watch.js'
  );
  document.body.innerHTML = '<div><p>Disposable email addresses are not accepted</p></div>';
  Object.assign(globalThis, {
    MutationObserver: dom.window.MutationObserver,
    Document: dom.window.Document,
    Element: dom.window.Element,
  });
  const baseline = snapshotConflictText(document);
  let hits = 0;
  const stop = watchEmailConflict(document, () => hits++, { baseline });
  // A container that changes around the old warning is still not a reaction to the fill.
  document.querySelector('div')?.insertAdjacentHTML('beforeend', '<span>Saved</span>');
  await Bun.sleep(600);
  expect(hits).toBe(0);
  document.body.insertAdjacentHTML('beforeend', '<p role="alert">This email is already taken</p>');
  await Bun.sleep(600);
  expect(hits).toBe(1);
  stop();
}, 10_000);
