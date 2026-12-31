/**
 * The extension's own pages in both browsers: each shell mounts, a rule is
 * previewed before it changes anything, and a code from demo mail is copied.
 * Moved from the Selenium Firefox suite.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, openPopup } from './launch';

setDefaultTimeout(60_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

/** Waits until the expression is true in the page. */
async function until(page: TestExtensionPage, expression: string, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await page.evaluate<boolean>(expression))) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${expression}`);
    await Bun.sleep(200);
  }
}

const SKIP_TOUR = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Skip tour')?.click()`;

for (const shell of ['popup', 'app', 'sidepanel']) {
  test(`${BROWSER}: the ${shell} page mounts and reads the addresses`, async () => {
    await (await openPopup(ext)).close();
    const page = await ext.openPage(`${shell}.html`);
    await page.waitFor('#app nav, #app footer');
    const found = await page.evaluate<boolean>(
      `(globalThis.browser ?? chrome).runtime.sendMessage({ type: 'getAddresses' }).then((result) =>
        result.success === true && result.addresses.some((a) => a.address === 'demo.user@example.com'))`
    );
    expect(found).toBe(true);
    await page.close();
  });
}

test(`${BROWSER}: a rule is previewed before it removes a label`, async () => {
  const key = 'demo.user@example.com_demo-seed-1';
  const now = Date.now();
  const setup = await openPopup(ext, {
    mailboxRules: [
      {
        id: 'remove-review',
        name: 'Remove review',
        enabled: true,
        field: 'senderDomain',
        contains: 'github.com',
        label: 'Review',
        labelOperation: 'remove',
        createdAt: now,
        updatedAt: now,
      },
    ],
    emailLabels: { [key]: ['Review', 'Keep'] },
  });
  await setup.evaluate(
    `(globalThis.browser ?? chrome).storage.session.set({ automationActiveTab: 'mailbox' })`
  );
  await setup.close();

  const page = await ext.openPage('popup.html?view=automation');
  const button = '#rule-row-remove-review button[aria-label^="Apply to stored mail"]';
  await page.waitFor(button, { timeoutMs: 10_000 });
  await page.evaluate(SKIP_TOUR);
  await page.click(button);
  await page.waitFor({ text: 'Review, Keep → Keep' });
  const labels = () =>
    page.evaluate<string>(
      `(globalThis.browser ?? chrome).storage.local.get('emailLabels').then((data) =>
        data.emailLabels?.[${JSON.stringify(key)}]?.join(','))`
    );
  expect(await labels()).toBe('Review,Keep');

  await page.click({ role: 'button', name: 'Apply', exact: true });
  const deadline = Date.now() + 10_000;
  while ((await labels()) !== 'Keep' && Date.now() < deadline) await Bun.sleep(200);
  expect(await labels()).toBe('Keep');
  await page.close();
});

test(`${BROWSER}: a code from a listed sender is copied to the clipboard`, async () => {
  // Demo message 0 is the GitHub one, with code 482901.
  await (
    await openPopup(ext, {
      demoMode: true,
      demoReceiveIndex: 0,
      otpAutoCopyList: ['github.com'],
    })
  ).close();
  const page = await ext.openPage('app.html?view=settings');
  await ext.clipboard.write('');
  await until(
    page,
    `(() => {
      ${SKIP_TOUR};
      const send = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Simulate new mail');
      send?.click();
      return !!send;
    })()`
  );
  const deadline = Date.now() + 10_000;
  while ((await ext.clipboard.read()) !== '482901' && Date.now() < deadline) await Bun.sleep(200);
  expect(await ext.clipboard.read()).toBe('482901');
  await page.close();
});

// Chrome runs a copy of the build whose website access is required, so it cannot be removed.
test.if(BROWSER === 'firefox')(
  'firefox: removing website access stops injection, and granting it restores it',
  async () => {
    const site = Bun.serve({
      port: 0,
      fetch: () =>
        new Response('<!doctype html><form><input id="email" type="email"></form>', {
          headers: { 'content-type': 'text/html' },
        }),
    });
    const origins = ['<all_urls>'];
    const injected = `document.querySelector('#email').hasAttribute('data-oc-pad-end')`;
    const open = () => ext.openPage(`http://localhost:${site.port}/`);
    try {
      await (await openPopup(ext)).close();
      await ext.permissions.grant({ origins });
      await ext.permissions.revoke({ origins });
      const popup = await openPopup(ext);
      await until(
        popup,
        `browser.scripting.getRegisteredContentScripts().then((scripts) => scripts.length === 0)`
      );
      const without = await open();
      await Bun.sleep(3000);
      expect(await without.evaluate<boolean>(injected)).toBe(false);
      await without.close();

      await ext.permissions.grant({ origins });
      const restored = await open();
      await until(restored, injected);
      await restored.close();
      await popup.close();
    } finally {
      site.stop(true);
    }
  }
);
