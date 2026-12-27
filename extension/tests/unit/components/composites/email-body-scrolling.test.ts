import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { addMessages, init, waitLocale } from 'svelte-i18n';
import en from '@/locales/en.json';

mock.module('wxt/browser', () => ({
  browser: { storage: { local: { get: async () => ({}) } } },
}));
addMessages('en', en);
init({ initialLocale: 'en', fallbackLocale: 'en' });
await waitLocale();

const { setupDom, renderComponent, unmountComponent, cleanupDom } = await import(
  '../../helpers/svelte-harness.js'
);
setupDom();

let resize: (() => void) | undefined;
globalThis.ResizeObserver = class {
  constructor(callback: ResizeObserverCallback) {
    resize = () => callback([], this as unknown as ResizeObserver);
  }
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

let wide = true;
Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
  configurable: true,
  get() {
    return 200;
  },
});
Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
  configurable: true,
  get() {
    return this.hasAttribute('data-email-table-scroll') && wide ? 600 : 200;
  },
});

let mounted: unknown;
afterEach(async () => {
  if (mounted) await unmountComponent(mounted);
  mounted = undefined;
  cleanupDom();
  wide = true;
});
afterAll(() => mock.restore());

test('overflowing email tables expose localized controls and preserve table contents', async () => {
  const { instance, target } = await renderComponent(
    'src/ui/components/composites/EmailBody.svelte',
    {
      html: '<table><tr><td>Receipt</td></tr></table>',
    }
  );
  mounted = instance;
  await new Promise((resolve) => setTimeout(resolve, 0));
  const shadow = target.querySelector('.email-body')?.shadowRoot;
  const scroller = shadow?.querySelector<HTMLElement>('[data-email-table-scroll]');
  const controls = shadow?.querySelector<HTMLElement>('.email-table-controls');
  const left = shadow?.querySelector<HTMLButtonElement>('[data-email-table-direction="left"]');
  const right = shadow?.querySelector<HTMLButtonElement>('[data-email-table-direction="right"]');
  expect(scroller?.textContent).toContain('Receipt');
  expect(scroller?.tabIndex).toBe(0);
  expect(scroller?.getAttribute('aria-label')).toBe(en.emailRendering.scrollTable);
  expect(controls?.hidden).toBe(false);
  expect(left?.getAttribute('aria-label')).toBe(en.emailRendering.scrollTableLeft);
  expect(right?.getAttribute('aria-label')).toBe(en.emailRendering.scrollTableRight);
  const scrollBy = mock((_options: ScrollToOptions) => {});
  if (!scroller || !left || !right) throw new Error('Missing table controls');
  scroller.scrollBy = scrollBy as typeof scroller.scrollBy;
  right.click();
  left.click();
  expect(scrollBy.mock.calls).toEqual([
    [{ left: 150, behavior: 'auto' }],
    [{ left: -150, behavior: 'auto' }],
  ]);
  wide = false;
  resize?.();
  expect(controls?.hidden).toBe(true);
  expect(scroller.hasAttribute('tabindex')).toBe(false);
  wide = true;
  resize?.();
  expect(controls?.hidden).toBe(false);
});
