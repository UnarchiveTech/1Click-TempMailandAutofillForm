/**
 * One browser per spec file: remember a new profile's state and put it back
 * before the next test. A file that adds what cannot be removed (bindings,
 * init scripts, script registrations) opts out with
 * `test.use({ freshBrowser: true })`; E2E_FRESH_BROWSER=1 opts everything out.
 */
import type { BrowserContext, Page, Worker } from '@playwright/test';

export interface ProfileState {
  storage: Record<string, unknown>;
  alarms: { name: string; scheduledTime: number; periodInMinutes?: number }[];
}

async function worker(context: BrowserContext): Promise<Worker> {
  return context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
}

/**
 * Restart the background worker from any extension page. What it holds in
 * memory, such as a mail check's result kept for a few seconds, would otherwise
 * answer for data a test has since replaced.
 */
export async function restartBackground(page: Page): Promise<void> {
  // Engine previews have no worker to restart, and Firefox and WebKit have no CDP.
  if (!page.url().startsWith('chrome-extension:')) return;
  const session = await page.context().newCDPSession(page);
  await session.send('ServiceWorker.enable');
  await session.send('ServiceWorker.stopAllWorkers');
  await session.detach();
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'getPerfReport' }));
}

/** Call once the fresh install has written its defaults. */
export async function captureProfile(context: BrowserContext): Promise<ProfileState> {
  const background = await worker(context);
  return background.evaluate(async () => ({
    storage: await chrome.storage.local.get(null),
    alarms: await chrome.alarms.getAll(),
  }));
}

export async function restoreProfile(
  context: BrowserContext,
  extensionUrl: string,
  state: ProfileState
): Promise<void> {
  // A persistent context needs one page left open, as a new one has.
  const blank = await context.newPage();
  await Promise.all(
    context
      .pages()
      .filter((page) => page !== blank)
      .map((page) => page.close())
  );
  await context.unrouteAll({ behavior: 'ignoreErrors' });
  await context.clearCookies();

  // Page storage is only reachable from the extension's own origin.
  await blank.goto(extensionUrl);
  await blank.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();
    const databases = await indexedDB.databases();
    for (const { name } of databases) if (name) indexedDB.deleteDatabase(name);
  });
  await restartBackground(blank);
  await blank.goto('about:blank');

  const background = await worker(context);
  await background.evaluate(async ({ storage, alarms }) => {
    await chrome.scripting.unregisterContentScripts();
    await chrome.alarms.clearAll();
    await chrome.storage.session.clear();
    await chrome.storage.local.clear();
    await chrome.storage.local.set(storage);
    for (const { name, scheduledTime, periodInMinutes } of alarms) {
      await chrome.alarms.create(name, { when: scheduledTime, periodInMinutes });
    }
  }, state);
}
