import { expect } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';

// The package does not export its `PageTarget` type.
type PageTarget = Parameters<TestExtensionPage['click']>[0];

import { BROWSER, open } from './launch';

export const T = { timeoutMs: 15_000 };

/** A click made by the browser's own pointer, so focus and hover follow. */
export const tap = (page: TestExtensionPage, target: PageTarget) =>
  page.click(target, { real: true, ...T });

export async function focus(page: TestExtensionPage, selector: string) {
  await page.expect(selector, T).toBeVisible();
  await page.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
}

export async function until(check: () => Promise<unknown>, what: string) {
  const end = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await Bun.sleep(100);
  }
}

/** Retries until the value matches, and reports the last value if it never does. */
export async function match(read: () => Promise<unknown>, expected: unknown, subset = false) {
  const end = Date.now() + 10_000;
  for (;;) {
    const actual = await read();
    try {
      if (subset) expect(actual).toMatchObject(expected as object);
      else expect(actual).toEqual(expected as never);
      return;
    } catch (error) {
      if (Date.now() > end) throw error;
      await Bun.sleep(100);
    }
  }
}

export const stored = async <V = unknown>(ext: TestExtensionHandle, key: string) =>
  (await ext.storage.get([key]))[key] as V;

export async function hover(page: TestExtensionPage, selector: string) {
  await page.hover(selector, T);
}

export const test_ = (name: string) => `${BROWSER}: ${name}`;
export { open };

/** Waits out entry animations, so a real click does not land on a moving control. */
export const still = (page: TestExtensionPage) =>
  until(
    () =>
      page.evaluate<boolean>(
        "document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity)"
      ),
    'animations to finish'
  );

/** Waits until a pointer at the element's centre would reach it (an intro may cover it). */
export const hittable = (page: TestExtensionPage, selector: string) =>
  until(
    () =>
      page.evaluate<boolean>(`(() => {
        const n = document.querySelector(${JSON.stringify(selector)});
        if (!n) return false;
        const r = n.getBoundingClientRect();
        return n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })()`),
    `${selector} to be uncovered`
  );
