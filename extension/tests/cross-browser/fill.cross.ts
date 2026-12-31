/**
 * Filling from the on-page controls, which sit in a closed shadow root, and a
 * saved login after the background has stopped. Moved from the Selenium suite.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, openPopup } from './launch';

const PAGE =
  '<!doctype html><title>Sign up</title><style>body{margin:120px 40px}input{display:block;margin:8px}</style>' +
  '<form><input id="fn" autocomplete="given-name"><input id="ln" autocomplete="family-name">' +
  '<input id="email" type="email" autocomplete="email">' +
  '<input id="pw" type="password" autocomplete="new-password">' +
  '<input id="pw2" type="password" autocomplete="new-password"><button>Sign up</button></form>';

setDefaultTimeout(60_000);

let ext: TestExtensionHandle;
let site: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  ext = await launch();
  site = Bun.serve({
    port: 0,
    fetch: () => new Response(PAGE, { headers: { 'content-type': 'text/html' } }),
  });
});

afterAll(async () => {
  site?.stop(true);
  await ext?.close();
});

/** Opens the signup page with the extension allowed on it and previews off. */
async function openSignup() {
  const popup = await openPopup(ext, {
    demoMode: false,
    autoRefreshInterval: 0,
    smartAutofillSettings: {
      dryRunPreview: false,
      humanLikeFilling: false,
      humanLikeTiming: false,
    },
  });
  if (BROWSER === 'firefox') await ext.permissions.grant({ origins: ['<all_urls>'] });
  await popup.close();
  const page = await ext.openPage(`http://localhost:${site.port}/`);
  expect(await ext.waitForContentScript(page, '#email[data-oc-pad-end]', 10_000)).toBe(true);
  return page;
}

/** Clicks one of the on-page buttons once it has moved from the corner it starts in. */
async function clickControl(page: TestExtensionPage, title: string) {
  const target = { css: `button[title="${title}"]`, pierce: true };
  const deadline = Date.now() + 10_000;
  let previous = '';
  while (Date.now() < deadline) {
    const { x, y } = await page.boundingBox(target);
    if (`${x},${y}` === previous && (x > 0 || y > 0)) break;
    previous = `${x},${y}`;
    await Bun.sleep(250);
  }
  await page.click(target, { real: true });
}

async function autofillAll(page: TestExtensionPage) {
  await clickControl(page, 'Autofill all fields');
  await page.expect('#email', { timeoutMs: 10_000 }).toHaveValue('demo.user@example.com');
}

test(`${BROWSER}: Autofill All fills the email, names and matching passwords`, async () => {
  const page = await openSignup();
  await autofillAll(page);
  for (const field of ['#fn', '#ln', '#pw']) expect(await page.value(field)).not.toBe('');
  expect(await page.value('#pw2')).toBe(await page.value('#pw'));
  await page.close();
});

test(`${BROWSER}: the wait panel fills a code that arrives while it is open`, async () => {
  const page = await openSignup();
  await autofillAll(page);
  await page.evaluate(
    `document.body.insertAdjacentHTML('afterbegin', '<input id="otp" autocomplete="one-time-code" maxlength="6">')`
  );
  await clickControl(page, 'Wait for OTP');
  await Bun.sleep(500);
  const popup = await ext.openPage('popup.html');
  const answer = await popup.evaluate<string>(`(async () => {
    const api = globalThis.browser ?? chrome;
    const tab = (await api.tabs.query({})).find((tab) => tab.url === ${JSON.stringify(page.url)});
    return JSON.stringify(await api.tabs.sendMessage(tab.id, {
      type: 'fillOTP', otp: '314159', sender: 'codes@localhost', recipient: 'demo.user@example.com',
    }));
  })()`);
  expect(answer).toContain('"handled":true');
  await popup.close();
  await page.expect('#otp', { timeoutMs: 10_000 }).toHaveValue('314159');
  await page.close();
});

test(`${BROWSER}: a saved login is readable after the background has stopped`, async () => {
  const password = 'e2e-Saved-Login-1!';
  const popup = await openPopup(ext, { demoMode: false, autoRefreshInterval: 0 });
  const run = <T>(body: string) =>
    popup.evaluate<T>(`(async () => { const api = globalThis.browser ?? chrome; ${body} })()`);
  const saved = await run<boolean>(
    `return (await api.runtime.sendMessage({
       type: 'saveLoginCredential',
       credential: { id: 'e2e-login', domain: 'login.example.com', email: 'demo.user@example.com',
                     username: 'demo.user', password: '${password}', createdAt: Date.now() },
       password: '${password}',
     })).success;`
  );
  expect(saved).toBe(true);
  const stored = () =>
    run<string>(`return JSON.stringify((await api.storage.local.get('loginInfo')).loginInfo);`);
  expect(await stored()).not.toContain(password);
  // Firefox cannot hide storage.local from content scripts, so the key moves out of it.
  if (BROWSER === 'firefox') {
    const moved = `api.storage.local.get(['1click_master_encryption_key', 'standard_key_moved'])
      .then((data) => !data['1click_master_encryption_key'] && data.standard_key_moved === true)`;
    const deadline = Date.now() + 10_000;
    while (!(await run<boolean>(`return ${moved};`)) && Date.now() < deadline) await Bun.sleep(200);
    expect(await run<boolean>(`return ${moved};`)).toBe(true);
  }
  // Without the session copy the background has to read the stored key again.
  await run(`await api.storage.session.remove('1click_master_encryption_key');`);
  await ext.stopBackground();
  const read = await run<string>(
    `return (await api.runtime.sendMessage({ type: 'findSiteReplay', domain: 'login.example.com' }))
       .credential?.password;`
  );
  expect(read).toBe(password);
  await popup.close();
});
