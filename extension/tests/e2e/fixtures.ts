/**
 * e2e/fixtures.ts
 *
 * Provides the native Chromium extension fixture and browser-engine previews.
 * Native runs load the extension and wait for its service worker. Preview runs
 * use the target build's production UI/background over a test API transport.
 *
 * Usage in tests:
 *   import { test, expect } from './fixtures';
 *   test('popup shows ...', async ({ extensionPage, extensionId }) => { ... });
 */

import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type Browser,
  type BrowserContext,
  test as base,
  chromium,
  expect,
  type Page,
  type TestInfo,
} from '@playwright/test';
import type { CDPSession } from 'playwright-core';
import {
  PAGE_TOUR_HISTORY_KEY,
  PAGE_TOUR_VERSION,
  pageTour,
} from '../../src/features/product-tour/page-tours';
import { KNOWN_VIEWS, type View } from '../../src/features/types/view-types';
import { readMailboxBags } from '../../src/utils/storage/mailbox-record-storage';
import { retainClosedRoots } from './closed-shadow-probe';
import { DEMO_FIXTURE_ORIGIN } from './demo-origin';
import { startReadyContext } from './extension-startup';
import { startIsolatedDisplay } from './isolated-display';
import { startOfflineServer } from './offline-server';
import { closePreviewContext } from './preview-cleanup';
import { type BuildTarget, buildPath, extensionUrl, installBuildPreview } from './preview-harness';
import { suppressScreenshotEvidence } from './screenshot-policy';
import { demoSeedStorage } from './seed';
import { captureProfile, type ProfileState, restoreProfile } from './shared-browser';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Serve the local demo fixture on an origin with a required host permission.
 * Production builds don't grant localhost access to scripting.executeScript,
 * which the lightweight content gate uses to load the autofill runtime.
 * Playwright intercepts this URL below; the signup page never hits the network.
 */
const DEMO_SIGNUP_URL = 'https://api.guerrillamail.com/__e2e__/signup-checkout.html';

const visitedPageTours = Object.fromEntries(
  [
    ...KNOWN_VIEWS,
    pageTour('autofill', 'profiles').id,
    pageTour('autofill', 'credentials').id,
    pageTour('autofill', 'sites').id,
    pageTour('organize', 'tags').id,
    pageTour('organize', 'labels').id,
    pageTour('organize', 'filters').id,
  ].map((id) => [id, PAGE_TOUR_VERSION])
);

/**
 * Native test inbox storage uses the same provider-backed model as the website.
 *
 * NOTE: mail must be seeded in the CURRENT 3.0 email-storage shape - an
 * `emailStorageAddressIndex` mapping addressId → address plus one
 * `storedEmailsByAddress_<addressId>` bag per mailbox (+ derived metadata).
 * The legacy flat `storedEmails` key is no longer read by getEmailMaps(), so
 * seeding it produces an empty mailbox (All (0)). See src/utils/storage/storage-keys.ts.
 */

export interface DemoSignupPage {
  page: Page;
  cdp: CDPSession | Page;
}

interface PopupOptions {
  view?: View;
  viewport?: { width: number; height: number };
  prepare?: (page: Page) => Promise<unknown>;
}

export async function dismissFirstRunTour(page: Page, label = 'Skip tour') {
  const skip = page.getByRole('button', { name: label, exact: true });
  await page.addLocatorHandler(skip, () => skip.click());
}

export async function openExtensionView(page: Page, view: View) {
  const url = new URL(page.url());
  url.searchParams.set('view', view);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
}

export async function readStoredTestMail(page: Page, addressId = 'demo-inbox-1') {
  const key = `storedEmailsByAddress_${encodeURIComponent(addressId)}`;
  const bags = await readMailboxBags(
    { get: (keys) => page.evaluate((keys) => chrome.storage.local.get(keys), keys) },
    [key]
  );
  return bags[key] ?? [];
}

function configureContext(context: BrowserContext, testInfo: TestInfo) {
  // This fixture creates contexts itself, so Playwright's built-in context
  // defaults do not apply. A missing locator must leave time to report it.
  context.setDefaultTimeout(15_000);
  context.setDefaultNavigationTimeout(30_000);
  suppressScreenshotEvidence(context, testInfo);
}

/** The one browser a worker keeps for the spec file it is running. */
interface BrowserSlot {
  current?: {
    key: string;
    context: BrowserContext;
    state: ProfileState;
    dispose: () => Promise<void>;
  };
}

function extensionWorker(context: BrowserContext, extensionId: string) {
  return context
    .serviceWorkers()
    .find((worker) => worker.url().startsWith(extensionUrl(extensionId)));
}

export const test = base.extend<
  {
    context: BrowserContext;
    extensionTarget: BuildTarget;
    extensionBuildPath: string;
    previewBase: string;
    chromiumArgs: string[];
    extensionId: string;
    extensionPage: Page;
    openPopup: (options?: PopupOptions) => Promise<Page>;
    sidepanelPage: Page;
    demoSignupPage: DemoSignupPage;
    legacyDemo: boolean;
    /** Start a new browser for every test instead of one per spec file. */
    freshBrowser: boolean;
    /** Reach real servers instead of the offline stand-in. */
    liveNetwork: boolean;
    seedWorkspace: () => Promise<void>;
  },
  {
    previewBrowser: (() => Promise<Browser>) | undefined;
    isolatedDisplay: string | undefined;
    browserSlot: BrowserSlot;
    offlineArgs: string[];
  }
>({
  legacyDemo: [false, { option: true }],
  freshBrowser: [false, { option: true }],
  liveNetwork: [false, { option: true }],
  offlineArgs: [
    async ({ browserName }, use, workerInfo) => {
      // Previews answer requests through their own transport.
      if (browserName !== 'chromium' || workerInfo.project.metadata.preview) {
        await use([]);
        return;
      }
      const server = await startOfflineServer();
      try {
        await use(server.chromiumArgs);
      } finally {
        await server.close();
      }
    },
    { scope: 'worker', timeout: 30_000 },
  ],
  browserSlot: [
    // Playwright requires a destructured argument; this one costs nothing.
    async ({ browserName: _ }, use) => {
      const slot: BrowserSlot = {};
      await use(slot);
      await slot.current?.dispose();
    },
    { scope: 'worker', timeout: 30_000 },
  ],
  extensionTarget: ['chrome', { option: true }],
  isolatedDisplay: [
    async ({ browserName }, use, workerInfo) => {
      if (
        browserName !== 'chromium' ||
        workerInfo.project.metadata.preview ||
        process.env.E2E_ISOLATE_CLIPBOARD !== '1'
      ) {
        await use(undefined);
        return;
      }
      if (process.platform !== 'linux' || process.env.E2E_NATIVE_HEADLESS === '1') {
        throw new Error('Clipboard isolation requires headed Chromium on Linux');
      }
      const server = await startIsolatedDisplay();
      try {
        await use(server.display);
      } finally {
        await server.close();
      }
    },
    { scope: 'worker', timeout: 30_000 },
  ],
  chromiumArgs: [[], { option: true }],
  // Allow an immutable build copy when another task is rebuilding shared output.
  extensionBuildPath: [
    async ({ extensionTarget }, use) => use(buildPath(extensionTarget)),
    { option: true },
  ],
  previewBrowser: [
    async ({ browserName, playwright }, use, workerInfo) => {
      if (!workerInfo.project.metadata.preview) {
        await use(undefined);
        return;
      }
      let browser: Browser | undefined;
      const open = async () => {
        if (!browser?.isConnected()) {
          browser = await playwright[browserName].launch(
            browserName === 'firefox'
              ? {
                  // The preview background page stands in for a native background
                  // context, which is not budgeted as a hidden web tab.
                  firefoxUserPrefs: {
                    'dom.min_background_timeout_value': 0,
                    'dom.min_background_timeout_value_without_budget_throttling': 0,
                    'dom.timeout.enable_budget_timer_throttling': false,
                  },
                }
              : {}
          );
        }
        return browser;
      };
      try {
        await use(open);
      } finally {
        await browser?.close();
      }
    },
    { scope: 'worker' },
  ],
  // Native extension loading uses Chromium; previews use the project's engine.
  context: [
    async (
      {
        browserName,
        previewBrowser,
        extensionBuildPath,
        chromiumArgs,
        isolatedDisplay,
        freshBrowser,
        browserSlot,
        liveNetwork,
        offlineArgs,
      },
      use,
      testInfo
    ) => {
      if (previewBrowser) {
        // Launch flags are process-wide. Tests requesting Chromium flags still
        // get a dedicated process, with a new isolated context as usual.
        const dedicated =
          browserName === 'chromium' && chromiumArgs.length
            ? await chromium.launch({ args: chromiumArgs })
            : undefined;
        try {
          const browser = dedicated ?? (await previewBrowser());
          const context = await browser.newContext({
            viewport: { width: 1280, height: 720 },
          });
          try {
            configureContext(context, testInfo);
            await context.addInitScript(retainClosedRoots);
            await use(context);
          } finally {
            await closePreviewContext(
              () => context.close(),
              () => browser.close()
            );
          }
        } finally {
          if (dedicated?.isConnected()) await dedicated.close();
        }
        return;
      }
      if (browserName !== 'chromium') {
        throw new Error(`Extension e2e requires a chromium project (got "${browserName}")`);
      }
      // Keep each profile in the test's writable, isolated artifact directory.
      // Some Windows sandboxes allow Chrome to launch from OS temp but block its
      // extension storage there, leaving storage promises pending indefinitely.
      // Keep Windows LevelDB paths below MAX_PATH even for long test names.
      // Each run owns a fresh UUID directory; never reuse a personal profile.
      const profileRoot = path.resolve('.wxt/pw');
      const headless = process.env.E2E_NATIVE_HEADLESS === '1';
      const open = async () => {
        const resolvedProfile = path.resolve(profileRoot, randomUUID());
        if (!resolvedProfile.startsWith(`${profileRoot}${path.sep}`))
          throw new Error('Test profile escaped its temporary root');
        try {
          const context = await chromium.launchPersistentContext(resolvedProfile, {
            // The full bundled Chromium supports side-loaded extensions in
            // headless mode. Keep headed runs available for focus diagnostics.
            headless,
            ...(headless ? { channel: 'chromium' as const } : {}),
            // GitHub's Linux runners block the user namespaces the sandbox needs
            // ("No usable sandbox!"), so it is off there only.
            chromiumSandbox: !(process.env.CI && process.platform === 'linux'),
            ...(isolatedDisplay
              ? { env: { ...process.env, DISPLAY: isolatedDisplay, WAYLAND_DISPLAY: '' } }
              : {}),
            // Explicit local override, shared with the browser geometry probes.
            ...(process.env.PW_CHROMIUM_EXEC
              ? { executablePath: process.env.PW_CHROMIUM_EXEC }
              : {}),
            args: [
              ...(isolatedDisplay ? ['--ozone-platform=x11'] : []),
              `--disable-extensions-except=${extensionBuildPath}`,
              `--load-extension=${extensionBuildPath}`,
              ...(liveNetwork || process.env.E2E_LIVE_NETWORK === '1' ? [] : offlineArgs),
              // Last, so a test's own resolver rules replace the ones above.
              ...chromiumArgs,
            ],
          });
          return { context, resolvedProfile };
        } catch (error) {
          await rm(resolvedProfile, { recursive: true, force: true });
          throw error;
        }
      };
      const dispose = async ({ context, resolvedProfile }: Awaited<ReturnType<typeof open>>) => {
        try {
          await context.close();
        } finally {
          await rm(resolvedProfile, { recursive: true, force: true });
        }
      };
      const launch = () =>
        startReadyContext(
          open,
          async ({ context }) => {
            if (
              !context
                .serviceWorkers()
                .some((worker) => worker.url().startsWith('chrome-extension://'))
            ) {
              await context.waitForEvent('serviceworker', {
                predicate: (worker) => worker.url().startsWith('chrome-extension://'),
                timeout: 15_000,
              });
            }
          },
          dispose
        );
      if (freshBrowser || process.env.E2E_FRESH_BROWSER === '1') {
        const launched = await launch();
        try {
          configureContext(launched.context, testInfo);
          await use(launched.context);
        } finally {
          await dispose(launched);
        }
        return;
      }
      const key = JSON.stringify([testInfo.file, extensionBuildPath, chromiumArgs]);
      let shared = browserSlot.current;
      if (shared && shared.key !== key) {
        browserSlot.current = undefined;
        await shared.dispose();
        shared = undefined;
      }
      if (shared) {
        const id = shared.context.serviceWorkers()[0]?.url().split('/')[2];
        await restoreProfile(
          shared.context,
          `chrome-extension://${id}/manifest.json`,
          shared.state
        );
      } else {
        const launched = await launch();
        const worker =
          launched.context.serviceWorkers()[0] ??
          (await launched.context.waitForEvent('serviceworker'));
        // The profile to return to is the one with fresh-install defaults written.
        await expect
          .poll(() =>
            worker.evaluate(async () => {
              const stored = await chrome.storage.local.get('smartAutofillSettings');
              return !!stored.smartAutofillSettings;
            })
          )
          .toBe(true);
        shared = {
          key,
          context: launched.context,
          state: await captureProfile(launched.context),
          dispose: () => dispose(launched),
        };
        browserSlot.current = shared;
      }
      configureContext(shared.context, testInfo);
      await use(shared.context);
    },
    { scope: 'test', timeout: 150_000 },
  ],

  previewBase: async ({ context, extensionTarget }, use, testInfo) => {
    await use(
      testInfo.project.metadata.preview ? await installBuildPreview(context, extensionTarget) : ''
    );
  },

  // Resolve the extension ID from the service worker URL
  extensionId: async ({ context, previewBase }, use) => {
    if (previewBase) {
      await use(previewBase);
      return;
    }
    // Wait for the background service worker to start
    let [background] = context.serviceWorkers();
    if (!background) {
      background = await context.waitForEvent('serviceworker', { timeout: 10_000 });
    }
    // Wait for fresh-install defaults before seeding an Extended test profile.
    await expect
      .poll(() =>
        background.evaluate(async () => {
          const { smartAutofillSettings } = await chrome.storage.local.get('smartAutofillSettings');
          return !!smartAutofillSettings;
        })
      )
      .toBe(true);
    // chrome-extension://<id>/background.js
    const id = background.url().split('/')[2];
    await use(id);
  },

  seedWorkspace: async ({ context, extensionId, legacyDemo }, use) => {
    await use(async () => {
      // Ordinary scenarios start in an established workspace. Guide scenarios
      // can clear this history explicitly before navigating to their page.
      const seed = { ...demoSeedStorage(legacyDemo), [PAGE_TOUR_HISTORY_KEY]: visitedPageTours };
      const writeSeed = (values: typeof seed) => chrome.storage.local.set(values);
      if (extensionId.startsWith('http:')) {
        const url = extensionUrl(extensionId, 'background.html');
        const page = context.pages().find((candidate) => candidate.url() === url);
        if (!page) throw new Error('Preview background unavailable while seeding');
        await page.evaluate(writeSeed, seed);
      } else {
        const worker = extensionWorker(context, extensionId);
        if (!worker) throw new Error('Extension worker unavailable while seeding');
        await worker.evaluate(writeSeed, seed);
      }
    });
  },

  // Allow route, viewport, and browser stubs to be set before the first load.
  openPopup: async ({ context, extensionId, seedWorkspace }, use) => {
    await seedWorkspace();
    await use(async ({ view, viewport = { width: 360, height: 600 }, prepare } = {}) => {
      const page = await context.newPage();
      await page.setViewportSize(viewport);
      await prepare?.(page);
      const url = extensionUrl(extensionId, view ? `popup.html?view=${view}` : 'popup.html');
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#app nav, #app footer', { timeout: 30_000 });
      // Context teardown owns every page, including pending browser-side calls.
      return page;
    });
  },

  extensionPage: [async ({ openPopup }, use) => await use(await openPopup()), { timeout: 60_000 }],

  sidepanelPage: [
    async ({ context, extensionId, seedWorkspace }, use) => {
      await seedWorkspace();
      const page = await context.newPage();
      await page.goto(extensionUrl(extensionId, 'sidepanel.html'), {
        waitUntil: 'domcontentloaded',
      });
      await page.waitForSelector('#app nav, #app footer', { timeout: 30_000 });
      await use(page);
    },
    { timeout: 60_000 },
  ],

  // A real web page (the demo signup form) with demo state seeded, plus a CDP
  // session to drive the content script's CLOSED shadow-root controls
  // (Playwright locators cannot pierce closed shadow roots, and the injected
  // buttons reject synthetic clicks via event.isTrusted).
  demoSignupPage: async ({ context, extensionId, previewBase, seedWorkspace }, use) => {
    await seedWorkspace();
    if (!previewBase) {
      const background = extensionWorker(context, extensionId);
      if (!background)
        throw new Error('Extension background unavailable while registering signup fixture');
      await background.evaluate(async () => {
        const id = 'test-signup-host';
        if ((await chrome.scripting.getRegisteredContentScripts({ ids: [id] })).length) return;
        await chrome.scripting.registerContentScripts([
          {
            id,
            matches: ['https://api.guerrillamail.com/*'],
            js: ['content-scripts/content.js'],
            allFrames: true,
            runAt: 'document_end',
          },
        ]);
      });
    }
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 1000 });
    const cdp = previewBase ? page : await context.newCDPSession(page);
    const demoUrl = previewBase
      ? `${DEMO_FIXTURE_ORIGIN}/demo/signup-checkout.html`
      : DEMO_SIGNUP_URL;
    await page.route(demoUrl, (route) =>
      route.fulfill({
        path: path.resolve(
          __dirname,
          '..',
          '..',
          'tests',
          'fixtures',
          'demo-pages',
          'signup-checkout.html'
        ),
        contentType: 'text/html',
      })
    );
    await page.goto(demoUrl);
    await use({ page, cdp });
  },
});

export { expect } from '@playwright/test';
