import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { expect, test } from './fixtures';
import { startIsolatedDisplay } from './isolated-display';

test('native browsers on separate displays keep their real clipboards independent', async ({
  extensionBuildPath,
  previewBase,
}) => {
  test.setTimeout(120_000);
  test.skip(
    !!previewBase || process.platform !== 'linux' || process.env.E2E_ISOLATE_CLIPBOARD !== '1'
  );
  const servers: Awaited<ReturnType<typeof startIsolatedDisplay>>[] = [];
  const root = path.resolve('.wxt/pw');
  const profiles = [path.join(root, randomUUID()), path.join(root, randomUUID())];
  if (profiles.some((profile) => !profile.startsWith(`${root}${path.sep}`))) {
    throw new Error('Clipboard test profile escaped its temporary root');
  }
  const contexts: Awaited<ReturnType<typeof chromium.launchPersistentContext>>[] = [];
  try {
    servers.push(await startIsolatedDisplay());
    servers.push(await startIsolatedDisplay());
    for (const [index, server] of servers.entries()) {
      contexts.push(
        await chromium.launchPersistentContext(profiles[index], {
          headless: false,
          env: { ...process.env, DISPLAY: server.display, WAYLAND_DISPLAY: '' },
          args: [
            '--ozone-platform=x11',
            `--disable-extensions-except=${extensionBuildPath}`,
            `--load-extension=${extensionBuildPath}`,
          ],
        })
      );
    }
    const pages = await Promise.all(
      contexts.map(async (context) => {
        const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
        const id = worker.url().split('/')[2];
        const page = await context.newPage();
        await page.goto(`chrome-extension://${id}/popup.html`);
        return page;
      })
    );
    await Promise.all(
      pages.map((page, index) =>
        page.evaluate((value) => navigator.clipboard.writeText(value), `worker-${index}`)
      )
    );
    await expect
      .poll(() =>
        Promise.all(pages.map((page) => page.evaluate(() => navigator.clipboard.readText())))
      )
      .toEqual(['worker-0', 'worker-1']);
    await pages[0].evaluate(() => navigator.clipboard.writeText('changed'));
    await expect
      .poll(() => pages[1].evaluate(() => navigator.clipboard.readText()))
      .toBe('worker-1');
  } finally {
    await Promise.allSettled(contexts.map((context) => context.close()));
    await Promise.allSettled(servers.map((server) => server.close()));
    await Promise.all(profiles.map((profile) => rm(profile, { recursive: true, force: true })));
  }
});
