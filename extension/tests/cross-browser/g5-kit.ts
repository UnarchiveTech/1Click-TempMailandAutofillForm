/** Shared setup for the g5 ports: one browser per file and the few actions ExtKitJS lacks. */

import { afterAll, beforeAll, expect, setDefaultTimeout } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, open } from './launch';

export { BROWSER };
export type Page = TestExtensionPage;
export let ext: TestExtensionHandle;

export function browserPerFile() {
  setDefaultTimeout(120_000);
  beforeAll(async () => {
    ext = await launch();
  });
  afterAll(async () => {
    await ext?.close();
  });
}

/**
 * A seeded page at a size. It loads again after the resize, so no view or layout
 * is carried over from the browser window's own size.
 */
export async function start(path = 'popup.html', options: Parameters<typeof open>[2] = {}) {
  const page = await open(ext, path, options);
  await page.goto(path);
  await quiet(page);
  return page;
}

/**
 * Waits for the page to stop redrawing. Keys pressed while the app is still
 * restoring its state land on controls that are about to be replaced.
 */
export async function quiet(page: Page) {
  await page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const done = () => {
          observer.disconnect();
          clearTimeout(limit);
          resolve(true);
        };
        let timer = setTimeout(done, 500);
        const limit = setTimeout(done, 5000);
        const observer = new MutationObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(done, 500);
        });
        observer.observe(document, { childList: true, subtree: true });
      })
  );
}

/** A click made with the browser's own pointer, as Playwright's is. */
export const tap = (page: Page, target: PageTarget) =>
  page.click(target, { real: true, timeoutMs: 10_000 });

export async function until<T>(read: () => Promise<T>, ok: (value: T) => boolean, ms = 10_000) {
  const deadline = Date.now() + ms;
  let value = await read();
  while (!ok(value)) {
    if (Date.now() > deadline) throw new Error(`Timed out; last value ${JSON.stringify(value)}`);
    await Bun.sleep(100);
    value = await read();
  }
  return value;
}

/** Waits until a JavaScript expression in the page is true. */
export const truthy = (page: Page, expression: string, ms = 10_000) =>
  until(
    () => page.evaluate<boolean>(`!!(${expression})`),
    (value) => value,
    ms
  ).catch(() => {
    throw new Error(`Never true: ${expression}`);
  });

export const stored = <T = unknown>(page: Page, key: string, area = 'local') =>
  page.evaluate(
    async (name: string, where: 'local' | 'session') =>
      (await chrome.storage[where].get(name))[name],
    key,
    area
  ) as Promise<T>;

export const box = (page: Page, target: PageTarget) =>
  page.boundingBox(target, { timeoutMs: 10_000 });

export const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;

export async function focus(page: Page, selector: string) {
  await truthy(page, q(selector));
  await page.evaluate(`${q(selector)}.focus()`);
  await truthy(page, `document.activeElement === ${q(selector)}`);
}

/** Expression listing the elements matching `selector` whose label or text is `name`. */
export const named = (selector: string, name: string | RegExp) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].filter((node) => { const text = (node.getAttribute('aria-label') || node.textContent || '').trim(); return ${
    typeof name === 'string' ? `text === ${JSON.stringify(name)}` : `${name}.test(text)`
  }; })`;

/** Reaches a control through the real tab order. `targets` is an expression giving elements. */
export async function tabTo(page: Page, targets: string) {
  await truthy(page, `[...${targets}].some((node) => node?.checkVisibility())`);
  let backwards = false;
  let unchanged = 0;
  for (let i = 0; i < 250; i++) {
    if (await page.evaluate<boolean>(`[...${targets}].includes(document.activeElement)`)) return;
    await page.evaluate('window.__before = document.activeElement');
    await page.keyboard.press(backwards ? 'Shift+Tab' : 'Tab');
    const same = await page.evaluate<boolean>('window.__before === document.activeElement');
    unchanged = same ? unchanged + 1 : 0;
    if (!backwards && unchanged >= 2) {
      backwards = true;
      unchanged = 0;
    }
  }
  throw new Error(`Not reachable through Tab: ${targets}`);
}

export async function doubleClick(page: Page, x: number, y: number) {
  await page.mouse.click(x, y, { clickCount: 1 });
  await page.mouse.click(x, y, { clickCount: 2 });
}

export async function rightClick(page: Page, target: PageTarget) {
  const at = await box(page, target);
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2, { button: 'right' });
}

export const noOverflow = async (page: Page, width: number) =>
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
    width
  );
