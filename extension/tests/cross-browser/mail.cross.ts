/**
 * Mail behaviour in both browsers: a fetched code reaches the page, and remote
 * pictures stay private. The same checks as in the Selenium Firefox suite, on
 * ExtKitJS routes instead of a local proxy. One browser for the whole file.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { RouteRequest, RouteResult, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { offlineReply } from '../e2e/offline-server';
import { BROWSER, launch, openPopup } from './launch';

const CODE = '602214';
const IMAGE_HOST = 'images.example.net';
const picture = new Uint8Array(
  await Bun.file(new URL('../../public/icons/icon16.png', import.meta.url)).arrayBuffer()
);
const inbox: Record<string, string>[] = [];
const pictureRequests: RouteRequest[] = [];
const PAGE =
  '<!doctype html><title>Sign up</title><form><input id="email" type="email" autocomplete="email">' +
  '<input id="otp" autocomplete="one-time-code" maxlength="6"><input type="password"></form>';

setDefaultTimeout(60_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
  await ext.route('https://*', (request): RouteResult => {
    const { url } = request;
    const target = new URL(url);
    const action = target.searchParams.get('f');
    if (target.hostname === IMAGE_HOST) {
      if (target.pathname !== '/picture.png') {
        // Gives the browser a cookie that a picture request must not send back.
        return {
          headers: { 'set-cookie': 'private-mail-test=1; Secure; SameSite=None' },
          contentType: 'text/html',
          body: '<!doctype html>cookie set',
        };
      }
      pictureRequests.push(request);
      return {
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'image/png',
        body: picture,
      };
    }
    // The image guard only fetches from a host that resolves to a public address.
    if (target.searchParams.get('name') === IMAGE_HOST && target.searchParams.get('type') === 'A') {
      return { json: { Status: 0, Answer: [{ type: 1, data: '8.8.8.8' }] } };
    }
    if (target.hostname === 'api.guerrillamail.com') {
      if (action === 'check_email') return { json: { list: inbox, count: inbox.length } };
      if (action === 'fetch_email' && inbox[0]) return { json: inbox[0] };
    }
    const reply = offlineReply(target.hostname, target);
    return { status: reply.status, json: reply.body };
  });
});

afterAll(async () => {
  await ext?.close();
});

test(`${BROWSER}: the background fetches new mail and its code reaches the page`, async () => {
  const site = Bun.serve({
    port: 0,
    fetch: () => new Response(PAGE, { headers: { 'content-type': 'text/html' } }),
  });
  try {
    const settings = {
      demoMode: false,
      otpOptInList: ['localhost'],
      // The seed switches automatic refresh off.
      autoRefreshInterval: 60_000,
    };
    const setup = await openPopup(ext, settings);
    if (BROWSER === 'firefox') await ext.permissions.grant({ origins: ['<all_urls>'] });
    await setup.close();

    const page = await ext.openPage(`http://localhost:${site.port}/`);
    expect(await ext.waitForContentScript(page, '#email[data-oc-pad-end]', 10_000)).toBe(true);

    const popup = await ext.openPage('popup.html');
    await popup.waitFor('.floating-nav');
    // Opening the popup checks the inbox itself; deliver only once that is over.
    await Bun.sleep(3000);
    inbox.push({
      mail_id: '1001',
      mail_from: 'codes@localhost',
      mail_subject: 'Your verification code',
      mail_excerpt: `Your verification code is ${CODE}.`,
      mail_body: `<p>Your verification code is ${CODE}.</p>`,
      mail_timestamp: String(Math.floor(Date.now() / 1000)),
      mail_read: '0',
    });
    // The extension's own polling alarm, brought forward so the test need not wait for it.
    await popup.evaluate(`(async () => {
      const api = globalThis.browser ?? chrome;
      await api.storage.local.remove(['emailPollingBaseDeadline', 'emailPollingBackoff']);
      await api.alarms.create('checkEmails', { when: Date.now() + 500 });
    })()`);
    await Bun.sleep(1000);
    await popup.close();

    const deadline = Date.now() + 15_000;
    while ((await page.value('#otp')) !== CODE && Date.now() < deadline) await Bun.sleep(200);
    expect(await page.value('#otp')).toBe(CODE);
    await page.close();
  } finally {
    site.stop(true);
  }
});

/** The opened message's text and picture, which sit inside shadow roots. */
const OPENED = `(() => {
  const roots = [document.querySelector('[data-message-scroll]')];
  let text = '', image = null;
  while (roots.length) {
    const root = roots.pop();
    if (!root) continue;
    text += root.textContent;
    image ||= root.querySelector('img[alt="Remote picture"]');
    for (const element of root.querySelectorAll('*'))
      if (element.shadowRoot) roots.push(element.shadowRoot);
  }
  return {
    open: text.includes('Readable message'),
    loaded: !!image && image.src.startsWith('data:image/png') && image.naturalWidth === 16,
    title: document.title,
  };
})()`;

type Opened = { open: boolean; loaded: boolean; title: string };

/** Stores a message with a remote picture and script, then opens it in the popup. */
async function openPictureMessage(showImages: boolean) {
  const seeded = {
    'storedEmailsByAddress_demo-inbox-1': [
      {
        id: 'picture-mail',
        from: 'sender@example.com',
        subject: 'Picture',
        body_html:
          '<p>Readable message</p><img width="40" height="40" alt="Remote picture" ' +
          `src="https://${IMAGE_HOST}/picture.png" onerror="document.title = 'ran'">` +
          '<script>document.title = "ran"</script>',
        received_at: Date.now(),
        original_inbox: 'demo.user@example.com',
      },
    ],
  };
  const popup = await openPopup(ext, {
    demoMode: false,
    showImages,
    autoRefreshInterval: 0,
    stripsEdgeCollapsed: true,
    htmlRenderingSettings: { guardRemoteImages: true },
    ...seeded,
  });
  const deadline = Date.now() + 15_000;
  let state: Opened = { open: false, loaded: false, title: '' };
  while (!state.open && Date.now() < deadline) {
    const row = `document.querySelector('#email-button-picture-mail')`;
    // A mail check left over from the test before can write over the seeded message.
    if (!(await popup.evaluate<boolean>(`!!${row}`))) {
      await ext.storage.set(seeded);
      await popup.reload();
      await Bun.sleep(500);
    }
    await popup.evaluate(`${row}?.click()`);
    // A click that is still opening the message must not be followed by another one.
    for (let wait = 0; wait < 10 && !state.open; wait++) {
      await Bun.sleep(200);
      state = await popup.evaluate<Opened>(OPENED);
    }
  }
  expect(state.open).toBe(true);
  return popup;
}

test(`${BROWSER}: an opened message loads no remote picture and runs no script`, async () => {
  pictureRequests.length = 0;
  const popup = await openPictureMessage(false);
  await Bun.sleep(2000);
  expect(pictureRequests).toHaveLength(0);
  expect((await popup.evaluate<Opened>(OPENED)).title).not.toBe('ran');
  await popup.close();
});

test(`${BROWSER}: an allowed remote picture loads without cookies or referrer`, async () => {
  const site = await ext.openPage(`https://${IMAGE_HOST}/cookie`);
  await site.close();
  pictureRequests.length = 0;
  const popup = await openPictureMessage(true);
  const deadline = Date.now() + 10_000;
  while (!(await popup.evaluate<Opened>(OPENED)).loaded && Date.now() < deadline) {
    await Bun.sleep(200);
  }
  expect((await popup.evaluate<Opened>(OPENED)).loaded).toBe(true);
  expect(pictureRequests.length).toBeGreaterThan(0);
  for (const request of pictureRequests) {
    // Firefox reports what the background asked `fetch` for; Chrome shows the cookie it would send.
    if (BROWSER === 'firefox') expect(request.credentials).toBe('omit');
    else expect(request.headers.cookie).toBeUndefined();
    expect(request.referrerPolicy).toBe('no-referrer');
  }
  await popup.close();
});

/** Sends the message the background sends when a code arrives, and returns the page's answer. */
async function sendCode(popup: TestExtensionPage, url: string, otp: string): Promise<string> {
  return popup.evaluate<string>(`(async () => {
    const api = globalThis.browser ?? chrome;
    const tab = (await api.tabs.query({})).find((tab) => tab.url === ${JSON.stringify(url)});
    return JSON.stringify(await api.tabs.sendMessage(tab.id, {
      type: 'fillOTP', otp: ${JSON.stringify(otp)},
      sender: 'codes@localhost', recipient: 'demo.user@example.com',
    }));
  })()`);
}

test(`${BROWSER}: a code is filled only on a site that opted in`, async () => {
  const site = Bun.serve({
    port: 0,
    fetch: () => new Response(PAGE, { headers: { 'content-type': 'text/html' } }),
  });
  const url = `http://localhost:${site.port}/`;
  /** Opens the site with this opt-in list and offers it a code. */
  const offer = async (otpOptInList: string[]) => {
    const popup = await openPopup(ext, { demoMode: false, otpOptInList, autoRefreshInterval: 0 });
    if (BROWSER === 'firefox') await ext.permissions.grant({ origins: ['<all_urls>'] });
    const page = await ext.openPage(url);
    expect(await ext.waitForContentScript(page, '#email[data-oc-pad-end]', 10_000)).toBe(true);
    const answer = await sendCode(popup, url, '271828');
    await popup.close();
    return { page, answer };
  };
  try {
    const refused = await offer([]);
    expect(refused.answer).toContain('not_opted_in');
    await Bun.sleep(500);
    expect(await refused.page.value('#otp')).toBe('');
    await refused.page.close();

    const allowed = await offer(['localhost']);
    expect(allowed.answer).toContain('"handled":true');
    const deadline = Date.now() + 10_000;
    while ((await allowed.page.value('#otp')) !== '271828' && Date.now() < deadline) {
      await Bun.sleep(200);
    }
    expect(await allowed.page.value('#otp')).toBe('271828');
    await allowed.page.close();
  } finally {
    site.stop(true);
  }
});
