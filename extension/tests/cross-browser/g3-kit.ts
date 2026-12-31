/** Helpers shared by the g3-*.cross.ts files. */
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { readMailboxBags } from '../../src/utils/storage/mailbox-record-storage';
import { launch } from './launch';

// ExtKitJS does not export this type from its root.
export type PageTarget = Parameters<TestExtensionPage['click']>[0];

export const API = '(globalThis.browser ?? chrome)';
export const WAIT = { timeoutMs: 10_000 };

export const start = (): Promise<TestExtensionHandle> => launch();

/** Runs a function in the page with one JSON argument. */
export function run<R, A = undefined>(
  page: TestExtensionPage,
  fn: (arg: A) => R | Promise<R>,
  arg?: A
): Promise<R> {
  return page.evaluate<R>(`(${fn})(${JSON.stringify(arg) ?? ''})`);
}

/** Repeats an assertion until it stops throwing. */
export async function retry<T>(check: () => Promise<T>, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await Bun.sleep(100);
    }
  }
}

/**
 * A click with the browser's own pointer, as a person's is. ExtKitJS refuses a
 * covered target at once, so wait for what covers it (a toast, a sliding panel).
 */
export async function click(page: TestExtensionPage, target: PageTarget) {
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      return await page.click(target, { real: true, timeoutMs: 10_000 });
    } catch (error) {
      if (Date.now() > deadline || !String(error).includes('would not reach it')) throw error;
      await Bun.sleep(100);
    }
  }
}

/** Focuses the first visible match of a selector, then presses a key. */
export async function press(page: TestExtensionPage, selector: string, key: string) {
  await page.expect({ css: selector, nth: 'first' }, WAIT).toBeVisible();
  await run(
    page,
    (s: string) =>
      [...document.querySelectorAll<HTMLElement>(s)].find((e) => e.checkVisibility())?.focus(),
    selector
  );
  await page.keyboard.press(key);
}

export const rect = (page: TestExtensionPage, selector: string) =>
  run(
    page,
    (s: string) => {
      const element = [...document.querySelectorAll(s)].find((e) => e.checkVisibility());
      if (!element) throw new Error(`No visible ${s}`);
      const { x, y, width, height, right, bottom } = element.getBoundingClientRect();
      return { x, y, width, height, right, bottom };
    },
    selector
  );

export async function rescan(page: TestExtensionPage) {
  const result = await page.evaluate<{ success?: boolean }>(
    `${API}.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true })`
  );
  if (!result?.success) throw new Error('Detection rescan failed');
}

/** The seeded inbox's mail, whatever record format it is stored in by now. */
export async function storedMail<T = Record<string, unknown>>(ext: TestExtensionHandle) {
  const key = 'storedEmailsByAddress_demo-inbox-1';
  const bags = await readMailboxBags({ get: (keys) => ext.storage.get(keys as string[]) }, [key]);
  return (bags[key] ?? []) as unknown as T[];
}

/** Stops the background, then wakes it, so it holds nothing from before. */
export async function restartBackground(ext: TestExtensionHandle, page: TestExtensionPage) {
  try {
    await ext.stopBackground();
  } catch (error) {
    // Chrome may have put the worker to sleep by itself.
    if (!String(error).includes('no running service worker')) throw error;
  }
  await page.evaluate(`${API}.runtime.sendMessage({ type: 'getPerfReport' })`);
}
