import { dismissFirstRunTour, expect, test } from './fixtures';

test('HTML rendering setting exposes the guarded/direct choice and persists keyboard changes', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({ openView: 'settings', openViewAt: Date.now() });
  });
  await page.locator('#setting-subpage-html button').click();
  const mode = page.getByRole('switch', {
    name: 'Fetch remote images through the extension',
    exact: true,
  });
  await expect(mode).toBeChecked();
  await expect(
    mode.locator('..').getByText(/Off: load media directly in the reader/)
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath('guarded-image-setting-360x600.png'),
    animations: 'disabled',
  });
  await mode.press('Space');
  await expect(mode).not.toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('htmlRenderingSettings')).htmlRenderingSettings
            .guardRemoteImages
      )
    )
    .toBe(false);
  await mode.press('Space');
  await expect(mode).toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('htmlRenderingSettings')).htmlRenderingSettings
            .guardRemoteImages
      )
    )
    .toBe(true);
});

test('calendar and points exclusions survive rescans, with rich deals on rows and message headers', async ({
  extensionPage: page,
}, info) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': [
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
      })),
    });
    const result = await chrome.runtime.sendMessage({
      type: 'rescanEmailsForDetection',
      includeArchived: true,
    });
    if (!result?.success) throw new Error('Detection rescan failed');
  });
  await page.reload();
  for (const id of ['range', 'points'])
    await expect(page.locator(`#email-item-${id} [id^="otp-badge-"]`)).toHaveCount(0);
  for (const [id, label] of [
    ['percent', 'Deal: 12–30% off'],
    ['price', 'Deal: $80.00 $68.00'],
    ['multi', 'Multiple Deals'],
  ]) {
    await expect(page.locator(`#email-item-${id} .message-deal-badge`)).toHaveText(label);
    await page.locator(`#email-button-${id}`).click();
    await expect(page.locator('[data-message-header] .message-deal-badge')).toHaveText(label);
    if (id === 'price')
      await expect(page.locator('[data-message-header] .message-deal-badge s')).toHaveText(
        '$80.00'
      );
    await page.screenshot({
      path: info.outputPath(`deal-${id}-360x600.png`),
      animations: 'disabled',
    });
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  }
});

test('guarded remote image loading fails closed; explicitly selected direct mode loads in the reader', async ({
  extensionPage: page,
  context,
}) => {
  await dismissFirstRunTour(page);
  const requests: string[] = [];
  await context.route('https://images.example.test/**', async (route) => {
    requests.push(route.request().url());
    expect(route.request().headers()['user-agent']).toBeTruthy();
    await route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVQImWNgoBpgYGAAAAAAAP//AwAAAwAB9HFkpgAAAABJRU5ErkJggg==',
        'base64'
      ),
    });
  });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      showImages: true,
      htmlRenderingSettings: { guardRemoteImages: true },
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'remote',
          from: 'sender@example.com',
          subject: 'Remote image test',
          body_html:
            '<p>Local readable content</p><img width="40" height="40" alt="Remote photograph" src="https://images.example.test/photo.png">',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  });
  await page.reload();
  await page.locator('#email-button-remote').click();
  await expect(
    page.locator('[data-message-scroll]').getByText(/Some remote images or media were blocked/)
  ).toHaveCount(0);
  expect(requests).toHaveLength(0);
  await expect(page.getByRole('button', { name: /Display media/i })).toBeVisible();
  await expect(
    page.locator('[data-message-scroll] img[alt="Remote photograph"]')
  ).not.toHaveAttribute('src', /https:/);
  await page.evaluate(async () => {
    await chrome.storage.local.set({ htmlRenderingSettings: { guardRemoteImages: false } });
  });
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  await expect(page.locator('[data-message-scroll] img[alt="Remote photograph"]')).toHaveAttribute(
    'src',
    'https://images.example.test/photo.png'
  );
  await expect(
    page.locator('[data-message-scroll]').getByText(/Some remote images or media were blocked/)
  ).toHaveCount(0);
});

test('Display Media asks once globally and remembers a sender domain', async ({
  extensionPage: page,
  context,
}) => {
  await dismissFirstRunTour(page);
  await context.route('https://images.example.test/**', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVQImWNgoBpgYGAAAAAAAP//AwAAAwAB9HFkpgAAAABJRU5ErkJggg==',
        'base64'
      ),
    })
  );
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      showImages: false,
      htmlRenderingSettings: { guardRemoteImages: false },
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'show-media',
          from: 'sender@example.com',
          subject: 'Show media fixture',
          body_html:
            '<p>Body</p><img alt="First picture" src="https://images.example.test/first.png"><img alt="Second picture" src="https://images.example.test/second.png">',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
        {
          id: 'show-media-next',
          from: 'another-sender@example.com',
          subject: 'Later media fixture',
          body_html:
            '<p>Body</p><img alt="Later picture" src="https://images.example.test/later.png">',
          received_at: Date.now() - 600_000,
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  });
  await page.reload();
  await page.locator('#email-button-show-media').click();
  await expect(page.locator('[data-message-header] .message-pills > :last-child')).toHaveText(
    /Display media/i
  );
  const show = page
    .locator('[data-message-header]')
    .getByRole('button', { name: 'Display Media', exact: true });
  await expect(show).toBeVisible();
  const images = page.locator('.email-body img[src^="https://images.example.test/"]');
  await expect(images).toHaveCount(0);
  await show.click();
  await expect(page.getByRole('dialog', { name: 'Display media in all messages?' })).toBeVisible();
  await page.getByRole('button', { name: 'Display media once', exact: true }).click();
  await expect(images).toHaveCount(2);
  await expect(show).toHaveCount(0);
  await page.reload();
  await page.locator('#email-button-show-media-next').click();
  await expect(page.getByRole('dialog', { name: 'Display media from this domain?' })).toBeVisible();
  await expect(images).toHaveCount(0);
  await page.getByRole('button', { name: 'Always display from this domain' }).click();
  await expect(images).toHaveCount(1);
  expect(
    await page.evaluate(async () => (await chrome.storage.local.get('showImages')).showImages)
  ).toBe(false);
});

test('Display Media requests the guarded image origin and renders the returned image', async ({
  extensionPage: page,
}) => {
  await dismissFirstRunTour(page);
  const photoUrl = 'https://images.example.com/photo.png';
  await page.evaluate(async (url) => {
    await chrome.storage.local.set({
      showImages: false,
      messageMediaPreferences: { prompted: true },
      htmlRenderingSettings: { guardRemoteImages: true },
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'guarded-opt-in',
          from: 'sender@example.com',
          subject: 'Guarded image opt in',
          body_html: `<img alt="Guarded photo" src="${url}">`,
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  }, photoUrl);
  await page.reload();
  await page.locator('#email-button-guarded-opt-in').click();
  await page.evaluate((url) => {
    const photo =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVQImWNgoBpgYGAAAAAAAP//AwAAAwAB9HFkpgAAAABJRU5ErkJggg==';
    let granted = false;
    chrome.permissions.request = async ({ origins }: { origins?: string[] }) => {
      granted = navigator.userActivation.isActive && origins?.join() === `${new URL(url).origin}/*`;
      return granted;
    };
    const sendMessage = chrome.runtime.sendMessage;
    chrome.runtime.sendMessage = (...args: Parameters<typeof sendMessage>) => {
      const request = args[0] as { type?: string; url?: string };
      if (request?.type === 'fetchEmailImage') {
        return Promise.resolve({ success: granted && request.url === url, dataUrl: photo });
      }
      return Reflect.apply(sendMessage, chrome.runtime, args);
    };
  }, photoUrl);
  await page.getByRole('button', { name: /Display media/i }).click();
  const image = page.getByRole('img', { name: 'Guarded photo' });
  await expect(image).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect.poll(() => image.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(2);
});
