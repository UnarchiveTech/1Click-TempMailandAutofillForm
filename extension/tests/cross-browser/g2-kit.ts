/** Helpers for the g2-* ports. */
import { expect } from 'bun:test';
import type { PageTarget, TestExtensionPage } from 'extkitjs';

export const API = '(globalThis.browser ?? chrome)';
export const FLYOUT = 'body > [data-anchored-flyout]';
export const LAST_FLYOUT: PageTarget = { css: FLYOUT, nth: -1 };
export const lastFlyoutNode = `[...document.querySelectorAll('${FLYOUT}')].at(-1)`;
export const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
export const count = (page: TestExtensionPage, selector: string) =>
  page.evaluate<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);

export async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, what: string) {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() > deadline)
      throw new Error(`Timed out waiting for ${what}: ${JSON.stringify(value)}`);
    await Bun.sleep(100);
  }
}

export const truthy = (page: TestExtensionPage, expression: string, what = expression) =>
  until(() => page.evaluate<boolean>(expression), Boolean, what);

export async function gone(page: TestExtensionPage, selector: string) {
  await until(
    () => count(page, selector),
    (n) => n === 0,
    `${selector} to go`
  );
}

export async function focus(page: TestExtensionPage, selector: string) {
  await page.expect({ css: selector, nth: 0 }, { timeoutMs: 10_000 }).toBeVisible();
  await page.evaluate(`${q(selector)}.focus()`);
}

export async function keyOn(page: TestExtensionPage, selector: string, key: string) {
  await focus(page, selector);
  await page.keyboard.press(key);
}

export const click = (page: TestExtensionPage, target: PageTarget) =>
  page.click(target, { real: true, timeoutMs: 10_000 });

export async function rightClick(page: TestExtensionPage, target: PageTarget) {
  const box = await page.boundingBox(target, { timeoutMs: 10_000 });
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
}

/** A tab behind another is hidden: no animation frames, so layout never updates. */
// Firefox refuses bringToFront on an extension page, and has not needed it.
export const front = async (page: TestExtensionPage) => {
  if (process.env.E2E_BROWSER !== 'firefox') await page.bringToFront();
};

export async function goto(page: TestExtensionPage, path: string) {
  await front(page);
  await page.goto(path);
  await truthy(page, "!new URL(location.href).searchParams.has('view')", `${path} to be handled`);
  // A real click during the view's entrance can land before its handler or beside the control.
  await truthy(
    page,
    `!!document.querySelector('.view-crossfade') && !document.querySelector('.view-crossfade [aria-busy="true"]')
      && document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity)`,
    `${path} to settle`
  );
}

/** Geometry, portal and real hit testing: z-index alone proves neither. */
export async function usable(page: TestExtensionPage, node: string) {
  const state = `(() => {
    const node = ${node};
    if (!node) return 'missing';
    const r = node.getBoundingClientRect();
    const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && node.contains(t); };
    const nav = document.querySelector('[data-tour="footer-nav"]');
    let overNav = true;
    if (nav) {
      const b = nav.getBoundingClientRect();
      const left = Math.max(r.left, b.left), right = Math.min(r.right, b.right);
      const top = Math.max(r.top, b.top), bottom = Math.min(r.bottom, b.bottom);
      if (left < right && top < bottom) overNav = hit((left + right) / 2, (top + bottom) / 2);
    }
    return JSON.stringify({
      bounds: r.left >= 7 && r.top >= 7 && r.right <= innerWidth - 7 && r.bottom <= innerHeight - 7,
      hit: hit(r.left + r.width / 2, r.top + 6) && hit(r.left + r.width / 2, r.bottom - 6),
      portaled: node.parentElement === document.body,
      overNav,
      noScroll: document.documentElement.scrollWidth <= innerWidth,
    });
  })()`;
  const want = JSON.stringify({
    bounds: true,
    hit: true,
    portaled: true,
    overNav: true,
    noScroll: true,
  });
  await until(
    () => page.evaluate<string>(state),
    (value) => value === want,
    `usable ${node}`
  );
  expect(await page.evaluate<string>(state)).toBe(want);
}
