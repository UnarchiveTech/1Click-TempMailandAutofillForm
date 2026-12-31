/** Shared by the g4-*.cross.ts ports. */

import { expect } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { decodeRuleCollections } from '../../src/features/automation/action-format';

export const API = '(globalThis.browser ?? chrome)';
export const WAIT = { timeoutMs: 10_000 };

export async function until<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > deadline) return value;
    await Bun.sleep(100);
  }
}

export async function equals<T>(read: () => Promise<T>, expected: unknown) {
  const same = (value: T) => Bun.deepEquals(value, expected);
  expect<unknown>(await until(read, same)).toEqual(expected);
}

export const kit = (ext: () => TestExtensionHandle) => ({
  stored: async <T = unknown>(key: string) => (await ext().storage.get(key))[key] as T,
  rules: async (scope: 'mailboxRules' | 'addressTagRules' = 'mailboxRules') => {
    const stored = (await ext().storage.get('automationRules_v1')).automationRules_v1;
    return (decodeRuleCollections(stored)[scope] ?? []) as Record<string, unknown>[];
  },
});

export const button = (name: string | RegExp, within?: PageTarget): PageTarget => ({
  role: 'button',
  name,
  exact: true,
  ...(within ? { within } : {}),
});

/** Focuses a control and presses a key, as Playwright's locator.press does. */
export async function pressOn(page: TestExtensionPage, target: PageTarget, key: string) {
  await page.expect(target, WAIT).toBeVisible();
  const box = typeof target === 'string' ? target : null;
  if (box) await page.evaluate(`document.querySelector(${JSON.stringify(box)}).focus()`);
  else {
    // ExtKitJS has no focus(); a DOM focus is reached through a marker on the found element.
    const { x, y, width, height } = await page.boundingBox(target);
    await page.evaluate(
      `document.elementFromPoint(${x + width / 2}, ${y + height / 2})
        .closest('button,input,textarea,select,summary,a,[tabindex],[role=combobox],[role=slider]').focus()`
    );
  }
  await page.keyboard.press(key);
}

export const noOverflow = (page: TestExtensionPage, width: number) =>
  equals(() => page.evaluate<number>('document.documentElement.scrollWidth'), width);
