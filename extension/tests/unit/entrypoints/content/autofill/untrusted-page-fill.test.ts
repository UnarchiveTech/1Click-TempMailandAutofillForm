import { afterAll, describe, expect, mock, test } from 'bun:test';
import { JSDOM } from 'jsdom';

mock.module('wxt/browser', () => ({
  browser: {
    runtime: {
      id: 'test-extension',
      sendMessage: async () => ({ success: true, result: { isUsername: true } }),
    },
  },
}));

const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.test/signup' });
const originals = new Map<string, PropertyDescriptor | undefined>();
for (const [key, value] of Object.entries({
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLSelectElement: dom.window.HTMLSelectElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  Event: dom.window.Event,
  location: dom.window.location,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
})) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}
afterAll(() => {
  mock.restore();
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const { findUsernameField, fillExtendedProfileFields } =
  await import('@/entrypoints/content/autofill/form-filler.js');

function render(html: string): HTMLFormElement {
  document.body.innerHTML = `<form>${html}</form>`;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
    el.getBoundingClientRect = () =>
      ({ width: 300, height: 40, top: 100, left: 100, right: 400, bottom: 140 }) as DOMRect;
  }
  return document.querySelector('form') as HTMLFormElement;
}

describe('filling on an untrusted page', () => {
  test('a hidden username field is not chosen', async () => {
    const form = render('<input name="username" style="visibility:hidden">');
    expect(await findUsernameField(form)).toBeNull();
  });

  test('a select with no matching option is left alone', async () => {
    const form = render(
      '<select name="country"><option value="">-</option><option value="zz">Zedland</option></select>'
    );
    await fillExtendedProfileFields(form, { country: 'India' });
    expect((form.querySelector('select') as HTMLSelectElement).value).toBe('');
  });
});
