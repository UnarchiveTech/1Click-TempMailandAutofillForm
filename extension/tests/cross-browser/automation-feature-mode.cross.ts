/**
 * Ported from the Playwright spec feature-mode. The revoked-access test sees the
 * on-page controls with `pierce` instead of the DevTools protocol.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import {
  launchTestExtension,
  type PageTarget,
  type TestExtensionHandle,
  type TestExtensionPage,
} from 'extkitjs';
import { DEFAULT_FEATURES } from '../../src/features/settings/feature-mode';
import ar from '../../src/locales/ar.json' with { type: 'json' };
import { offlineReply } from '../e2e/offline-server';
import { demoSeedStorage } from '../e2e/seed';
import { BROWSER, launch, open, openPopup } from './launch';

setDefaultTimeout(90_000);

const wait = { timeoutMs: 10_000 };

/** The build as shipped: website access is not granted, unlike `launch()`'s Chrome copy. */
let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launchTestExtension({
    browser: BROWSER,
    rootDir: fileURLToPath(new URL('../..', import.meta.url)),
    outDir: `.output/${BROWSER}-mv3`,
    headless: true,
    windowSize: { width: 900, height: 700 },
  });
  await ext.route('https://*', ({ url }) => {
    const target = new URL(url);
    const reply = offlineReply(target.hostname, target);
    return { status: reply.status, json: reply.body };
  });
});

afterAll(async () => {
  await ext?.close();
});

const role = (name: string, value: string | RegExp, within?: PageTarget): PageTarget => ({
  role: name,
  name: value,
  exact: typeof value === 'string',
  within,
});

const extensionApi = <T>(page: TestExtensionPage, body: string) =>
  page.evaluate<T>(`(async () => { const api = globalThis.browser ?? chrome; ${body} })()`);

const scripts = (page: TestExtensionPage) =>
  extensionApi<number>(page, 'return (await api.scripting.getRegisteredContentScripts()).length;');

test(`${BROWSER}: fresh Minimal users can opt into selected Extended features and switch back`, async () => {
  // ExtKitJS's Chrome install never fires `onInstalled` with "install", so write what a fresh
  // install records. That the background records it is not covered here.
  await ext.storage.clear();
  await ext.storage.set({
    ...demoSeedStorage(true),
    featureMode: { mode: 'minimal', features: DEFAULT_FEATURES },
  });
  const page = await ext.openPage('popup.html');
  await page.setViewportSize(360, 600);

  await page.expect({ text: 'Your verification code', exact: true }, wait).toBeVisible();
  expect(await scripts(page)).toBe(0);
  // A button with a `title` is named by it alone, so the absent ones are also looked up by text.
  await page.expect(role('button', 'Activity'), wait).toHaveCount(0);
  await page.expect({ css: 'button', hasText: /^\s*Activity\s*$/ }, wait).toHaveCount(0);
  const nav = role('navigation', 'Main navigation');
  const item = (name: string): PageTarget => ({ css: 'button', hasText: name, within: nav });
  await page.expect(item('About'), wait).toBeVisible();
  await page.expect(item('More'), wait).toHaveCount(0);
  const dock = '[data-strip-dock]';
  await page.click(role('tab', 'Extended', dock));
  await page
    .expect({ text: 'Want to explore extended features?', within: dock }, wait)
    .toBeVisible();
  const preview = role('button', 'Organize', dock);
  await page.click(preview);
  const previewDialog: PageTarget = { role: 'dialog', name: 'Organize' };
  await page.waitFor(previewDialog);
  await page.evaluate(
    `[...document.querySelectorAll('[role="dialog"] button, dialog button')]
      .find((b) => (b.getAttribute('aria-label') ?? b.textContent.trim()) === 'Close').focus()`
  );
  await page.keyboard.press('Tab');
  await page
    .expect({ role: 'region', name: 'Organize', within: previewDialog }, wait)
    .toBeFocused();
  await page.click({ role: 'button', name: 'Back', within: previewDialog });
  await page.click({ role: 'button', name: 'No, continue using Minimal Mode' });
  await page.click(preview);
  await page.reload();
  await page.click(role('button', 'Enable Organize'));
  const deadline = Date.now() + 10_000;
  let mode: unknown;
  do {
    mode = (await ext.storage.get('featureMode')).featureMode;
    await Bun.sleep(100);
  } while (!(mode as { minimalFeatures?: object })?.minimalFeatures && Date.now() < deadline);
  expect(mode).toMatchObject({ mode: 'minimal', minimalFeatures: { organize: true } });

  await page.goto('popup.html?view=settings');
  const minimal: PageTarget = { role: 'radio', name: /^Minimal/ };
  const extended: PageTarget = { role: 'radio', name: /^Extended/ };
  await page.expect(minimal, wait).toBeChecked();
  await page.check(extended);
  const features: PageTarget = {
    role: 'checkbox',
    within: { css: 'fieldset, [role="group"]', hasText: 'Extended features', nth: 'last' },
  };
  await page.expect(features, wait).toHaveCount(5);
  for (let index = 0; index < 5; index++) {
    await page.expect({ ...features, nth: index }, wait).toBeChecked();
  }
  const activity: PageTarget = { role: 'checkbox', name: /Activity timeline/ };
  await page.check(activity, false);
  await page.click(role('button', 'Save'));
  const allow = role('button', 'Allow website access');
  await page.expect(allow, wait).toBeVisible();
  expect(await scripts(page)).toBe(0);
  expect(
    await extensionApi<boolean>(
      page,
      `return api.permissions.contains({ origins: ['<all_urls>'] });`
    )
  ).toBe(false);

  await page.check(minimal);
  await page.click(role('button', 'Save'));
  await page.expect(allow, wait).toHaveCount(0);
  await page.check(extended);
  await page.expect(activity, wait).not.toBeChecked();
  await page.expect({ role: 'checkbox', name: /Mailbox and site automation/ }, wait).toBeChecked();
  const stored = (await ext.storage.get('storedEmailsByAddress_demo-inbox-1'))[
    'storedEmailsByAddress_demo-inbox-1'
  ];
  expect(JSON.stringify(stored)).toContain('demo-seed-1');
  await page.close();
});

test(`${BROWSER}: the popup logo follows the chosen interface language and keeps the brand`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: { language: 'ar', locale: 'ar', preferredLanguage: 'ar' },
  });
  const logo: PageTarget = { css: 'button', hasText: 'AltBox', nth: 'first' };
  await page.expect(logo, wait).toHaveAttribute('aria-label', ar.nav.about);
  for (const text of [ar.actionTitle.logoTempMail, ar.actionTitle.logoFormAutofill, 'AltBox']) {
    await page.expect({ text, exact: true, within: logo }, wait).toBeVisible();
  }
  await page.close();
});

test(`${BROWSER}: two Settings windows save independent feature choices`, async () => {
  const first = await open(ext, 'popup.html?view=settings');
  const second = await ext.openPage('popup.html?view=settings');
  const activity: PageTarget = { role: 'checkbox', name: /Activity timeline/ };
  const automation: PageTarget = { role: 'checkbox', name: /Mailbox and site automation/ };
  await first.check(activity, false);
  await second.check(automation, false);
  await first.click(role('button', 'Save'));
  await second.expect(activity, wait).not.toBeChecked();
  await second.click(role('button', 'Save'));
  await first.expect(automation, wait).not.toBeChecked();
  await first.expect(activity, wait).not.toBeChecked();
  await first.close();
  await second.close();
});

test(`${BROWSER}: animation and language settings update an already-open extension window`, async () => {
  const first = await open(ext, 'popup.html?view=settings', {
    settings: { uiDensity: 'expanded' },
  });
  const second = await ext.openPage('app.html');
  await second.expect('html', wait).toHaveAttribute('lang', 'en');
  const sidebar = await ext.openPage('sidepanel.html');
  await sidebar.setViewportSize(1100, 760);

  await first.click({ role: 'switch', name: 'UI animations', exact: true });
  await second.expect('html', wait).toHaveAttribute('data-ui-motion-off', '');
  await sidebar.expect('html', wait).toHaveAttribute('data-ui-motion-off', '');
  await sidebar.click({
    role: 'button',
    name: 'Language',
    within: '[data-workspace-header]',
  });
  await sidebar.click({ role: 'option', name: /العربية/ });
  for (const page of [sidebar, first, second]) {
    await page.expect('html', wait).toHaveAttribute('lang', 'ar');
  }
  await second.expect('html', wait).toHaveAttribute('dir', 'rtl');
  for (const page of [first, second, sidebar]) await page.close();
});

test(`${BROWSER}: an open signup page removes its autofill controls when the site grant is revoked`, async () => {
  const site = Bun.serve({
    port: 0,
    fetch: () =>
      new Response(
        '<!doctype html><title>Sign up</title><form><input id="email" type="email" autocomplete="email">' +
          '<input type="password" autocomplete="new-password"><button>Sign up</button></form>',
        { headers: { 'content-type': 'text/html' } }
      ),
  });
  const granted = await launch();
  try {
    const popup = await openPopup(granted, { demoMode: false, autoRefreshInterval: 0 });
    if (BROWSER === 'firefox') await granted.permissions.grant({ origins: ['<all_urls>'] });
    const page = await granted.openPage(`http://localhost:${site.port}/`);
    expect(await granted.waitForContentScript(page, '#email[data-oc-pad-end]', 10_000)).toBe(true);
    const toolbar: PageTarget = { css: 'button[title="Autofill all fields"]', pierce: true };
    await page.expect(toolbar, wait).toHaveCount(1);
    // The same all-site grant transition the background reports, without a prompt.
    await granted.storage.set({ websiteAccessGranted: true });
    await granted.storage.set({ websiteAccessGranted: false });
    await page.expect('#email[data-oc-pad-end]', wait).toHaveCount(0);
    expect(await page.evaluate("document.querySelector('#email').style.paddingInlineEnd")).toBe('');
    await page.expect(toolbar, wait).toHaveCount(0);
    await popup.close();
  } finally {
    await granted.close();
    site.stop(true);
  }
});
