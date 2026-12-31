/** Ported from deal-details-and-remote-images (screenshots left out). */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { match, open, stored, T, tap, test_, until } from './g6-kit';
import { launch } from './launch';

setDefaultTimeout(90_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const KEY = 'storedEmailsByAddress_demo-inbox-1';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVQImWNgoBpgYGAAAAAAAP//AwAAAwAB9HFkpgAAAABJRU5ErkJggg==',
  'base64'
);
const mail = (id: string, body: string, extra: object = {}) => ({
  id,
  from: 'sender@example.com',
  subject: 'Remote image test',
  body_html: body,
  received_at: Date.now(),
  original_inbox: 'demo.user@example.com',
  ...extra,
});
const guardSetting = async () =>
  (await stored<{ guardRemoteImages: boolean }>(ext, 'htmlRenderingSettings'))?.guardRemoteImages;
/** Every <img> under the message, including inside the body's shadow root. */
const images = (page: TestExtensionPage, root: string) =>
  page.evaluate<{ alt: string; src: string; width: number }[]>(`(() => {
    const found = [];
    const walk = (node) => {
      for (const el of node.querySelectorAll('*')) {
        if (el.tagName === 'IMG') found.push({ alt: el.alt, src: el.getAttribute('src') ?? '', width: el.naturalWidth });
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    for (const el of document.querySelectorAll(${JSON.stringify(root)})) {
      walk(el);
      if (el.shadowRoot) walk(el.shadowRoot);
    }
    return found;
  })()`);
const remote = async (page: TestExtensionPage) =>
  (await images(page, '.email-body')).filter((i) =>
    i.src.startsWith('https://images.example.test/')
  ).length;
const toggle = async (page: TestExtensionPage) => {
  // The first of two matches; the other is a hidden copy of the page.
  await page.evaluate(
    `document.querySelector('[aria-label="Fetch remote images through the extension"]').focus()`
  );
  await page.keyboard.press('Space');
};
const blockedNotice = {
  text: /Some remote images or media were blocked/,
  within: '[data-message-scroll]',
};

test(
  test_('HTML rendering exposes the guarded/direct choice and keeps keyboard changes'),
  async () => {
    const page = await open(ext, 'popup.html?view=settings');
    await page.click('#setting-subpage-html button', T);
    const mode = {
      role: 'switch',
      name: 'Fetch remote images through the extension',
      nth: 'first' as const, // A hidden copy of the page also matches.
      exact: true,
    };
    await page.expect(mode, T).toHaveAttribute('aria-checked', 'true');
    expect(
      await page.evaluate<boolean>(
        '/Off: load media directly in the reader/.test(document.body.innerText)'
      )
    ).toBe(true);
    await toggle(page);
    await page.expect(mode).toHaveAttribute('aria-checked', 'false');
    await match(guardSetting, false);
    await toggle(page);
    await page.expect(mode).toHaveAttribute('aria-checked', 'true');
    await match(guardSetting, true);
    await page.close();
  }
);

test(
  test_('calendar and points stay excluded after a rescan; deals show on rows and headers'),
  async () => {
    const items = [
      {
        id: 'range',
        subject: 'Verification notice',
        body_html: '<p>24 - 31 October</p>',
        otp: '2431',
      },
      { id: 'points', subject: 'Verification notice', body_html: '<p>0 pts</p>', otp: '0pts' },
      { id: 'percent', subject: '30% off on shoes', body_html: '<p>12% on hats. Tax 8%.</p>' },
      { id: 'price', subject: 'Special offer', body_html: '<p><del>$80.00</del> $68.00</p>' },
      {
        id: 'multi',
        subject: 'Special offers',
        body_html: '<p><s>$80</s> $68</p><p><s>$100</s> $90</p>',
      },
    ].map((item, i) => ({
      ...item,
      from: 'offers@example.com',
      received_at: Date.now() - i * 1000,
      original_inbox: 'demo.user@example.com',
    }));
    const page = await open(ext, 'popup.html', {
      settings: { threadGrouping: false, stripsEdgeCollapsed: true, [KEY]: items },
    });
    const result = await page.evaluate<{ success: boolean }>(
      "chrome.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true })"
    );
    expect(result.success).toBe(true);
    await page.reload();
    await page.expect('#email-button-range', T).toBeVisible();
    for (const id of ['range', 'points'])
      await page.expect({ css: `#email-item-${id} [id^="otp-badge-"]` }).toHaveCount(0);
    for (const [id, label] of [
      ['percent', 'Deal: 12–30% off'],
      ['price', 'Deal: $80.00 $68.00'],
      ['multi', 'Multiple Deals'],
    ]) {
      await page.expect(`#email-item-${id} .message-deal-badge`, T).toHaveText(label as string);
      // A page click: rows slide back into place, and a pointer click could hit the neighbour.
      await page.click(`#email-button-${id}`, T);
      await page.expect('[data-message-header] .message-deal-badge', T).toHaveText(label as string);
      if (id === 'price')
        await page.expect('[data-message-header] .message-deal-badge s').toHaveText('$80.00');
      await tap(page, { role: 'button', name: 'Back', exact: true });
    }
    await page.close();
  }
);

test(test_('guarded image loading fails closed; direct mode loads in the reader'), async () => {
  const route = await ext.route('https://images.example.test/**', {
    contentType: 'image/png',
    body: PNG,
  });
  const page = await open(ext, 'popup.html', {
    settings: {
      showImages: true,
      htmlRenderingSettings: { guardRemoteImages: true },
      stripsEdgeCollapsed: true,
      [KEY]: [
        mail(
          'remote',
          '<p>Local readable content</p><img width="40" height="40" alt="Remote photograph" src="https://images.example.test/photo.png">'
        ),
      ],
    },
  });
  await tap(page, '#email-button-remote');
  await page.expect({ role: 'button', name: /Display media/i }, T).toBeVisible();
  await page.expect(blockedNotice).toHaveCount(0);
  expect(route.requests).toHaveLength(0);
  const photo = async () =>
    (await images(page, '[data-message-scroll], .email-body')).find(
      (i) => i.alt === 'Remote photograph'
    );
  expect((await photo())?.src ?? '').not.toMatch(/https:/);
  await ext.storage.set({ htmlRenderingSettings: { guardRemoteImages: false } });
  await until(async () => route.requests.length > 0, 'a direct image request');
  expect(route.requests[0]?.headers['user-agent']).toBeTruthy();
  await match(async () => (await photo())?.src, 'https://images.example.test/photo.png');
  await page.expect(blockedNotice).toHaveCount(0);
  route.unroute();
  await page.close();
});

test(test_('Display Media asks once globally and remembers a sender domain'), async () => {
  const route = await ext.route('https://images.example.test/**', {
    contentType: 'image/png',
    body: PNG,
  });
  const page = await open(ext, 'popup.html', {
    settings: {
      showImages: false,
      htmlRenderingSettings: { guardRemoteImages: false },
      [KEY]: [
        mail(
          'show-media',
          '<p>Body</p><img alt="First picture" src="https://images.example.test/first.png"><img alt="Second picture" src="https://images.example.test/second.png">'
        ),
        mail(
          'show-media-next',
          '<p>Body</p><img alt="Later picture" src="https://images.example.test/later.png">',
          { from: 'another-sender@example.com', received_at: Date.now() - 600_000 }
        ),
      ],
    },
  });
  await tap(page, '#email-button-show-media');
  await page
    .expect('[data-message-header] .message-pills > :last-child', T)
    .toHaveText(/Display media/i);
  const show = {
    role: 'button',
    name: 'Display Media',
    exact: true,
    within: '[data-message-header]',
  };
  await page.expect(show).toBeVisible();
  expect(await remote(page)).toBe(0);
  await tap(page, show);
  await page.expect({ role: 'dialog', name: 'Display media in all messages?' }, T).toBeVisible();
  await tap(page, { role: 'button', name: 'Display media once', exact: true });
  await match(() => remote(page), 2);
  await page.expect(show).toHaveCount(0);
  await page.reload();
  await tap(page, '#email-button-show-media-next');
  await page.expect({ role: 'dialog', name: 'Display media from this domain?' }, T).toBeVisible();
  expect(await remote(page)).toBe(0);
  await tap(page, { role: 'button', name: 'Always display from this domain' });
  await match(() => remote(page), 1);
  expect(await stored(ext, 'showImages')).toBe(false);
  route.unroute();
  await page.close();
});

test(test_('Display Media requests the guarded image origin and renders the result'), async () => {
  const url = 'https://images.example.com/photo.png';
  const page = await open(ext, 'popup.html', {
    settings: {
      showImages: false,
      messageMediaPreferences: { prompted: true },
      htmlRenderingSettings: { guardRemoteImages: true },
      [KEY]: [mail('guarded-opt-in', `<img alt="Guarded photo" src="${url}">`)],
    },
  });
  await tap(page, '#email-button-guarded-opt-in');
  await page.expect({ role: 'button', name: /Display media/i }, T).toBeVisible();
  await page.evaluate(`(() => {
    const url = ${JSON.stringify(url)};
    const photo = 'data:image/png;base64,${PNG.toString('base64')}';
    let granted = false;
    chrome.permissions.request = async ({ origins }) => {
      granted = navigator.userActivation.isActive && origins?.join() === new URL(url).origin + '/*';
      return granted;
    };
    const send = chrome.runtime.sendMessage;
    chrome.runtime.sendMessage = (...args) =>
      args[0]?.type === 'fetchEmailImage'
        ? Promise.resolve({ success: granted && args[0].url === url, dataUrl: photo })
        : Reflect.apply(send, chrome.runtime, args);
  })()`);
  await tap(page, { role: 'button', name: /Display media/i });
  const photo = async () =>
    (await images(page, '.email-body')).find((i) => i.alt === 'Guarded photo');
  await until(async () => (await photo())?.src.startsWith('data:image/png;base64,'), 'the image');
  await match(async () => (await photo())?.width, 2);
  await page.close();
});
