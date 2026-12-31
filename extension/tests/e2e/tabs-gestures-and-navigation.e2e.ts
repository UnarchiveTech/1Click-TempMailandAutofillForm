import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('address actions expand inline in two rows and collapse', async ({ openPopup }, info) => {
  const page = await openPopup({ view: 'addresses', viewport: { width: 360, height: 640 } });
  await dismissFirstRunTour(page);
  const row = page.locator('[data-address="demo.user@example.com"]');
  const toggle = row.getByRole('button', { name: 'More actions' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const actions = row.getByRole('group', { name: 'More actions' });
  await expect(actions).toBeVisible();
  const tops = await actions
    .locator('button')
    .evaluateAll((nodes) => [
      ...new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().top))),
    ]);
  expect(tops).toHaveLength(2);
  expect(
    await actions.locator('button').evaluateAll((nodes) =>
      nodes.every((node) => {
        const rect = node.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= 360 && node.scrollWidth <= node.clientWidth + 1;
      })
    )
  ).toBe(true);
  await page.screenshot({ path: info.outputPath('address-actions.png'), animations: 'disabled' });
  expect(await actions.getByRole('button', { name: 'Delete' }).count()).toBe(1);
  await toggle.click();
  await expect(actions).toHaveCount(0);
});

test('horizontal scrolling selects the reached tab', async ({ openPopup }) => {
  const page = await openPopup({ view: 'organize', viewport: { width: 360, height: 640 } });
  await dismissFirstRunTour(page);
  const list = page.getByRole('tablist', { name: 'Organize' });
  // The three names fit the popup, so narrow the row to make it scroll.
  await list.evaluate((node) => {
    node.style.maxWidth = '200px';
  });
  await expect
    .poll(() => list.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeGreaterThan(0);
  await list.hover();
  await page.mouse.wheel(1000, 0);
  await expect(page.getByRole('tab', { name: /^Filters/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('the floating navigation keeps its width when changing pages', async ({ openPopup }) => {
  const page = await openPopup({
    view: 'mailbox',
    viewport: { width: 360, height: 640 },
    prepare: (page) => page.emulateMedia({ reducedMotion: 'reduce' }),
  });
  const nav = page.locator('.floating-nav');
  await expect(nav.getByRole('button', { name: /Mailbox/ })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const before = await nav.evaluate((node) => node.getBoundingClientRect().width);
  const addresses = nav.getByRole('button', { name: /Addresses/ });
  await addresses.click();
  await expect(addresses).toHaveAttribute('aria-current', 'page');
  await expect
    .poll(() =>
      nav.evaluate((node, width) => Math.abs(node.getBoundingClientRect().width - width), before)
    )
    .toBeLessThanOrEqual(1);
});

test('settings puts Material contrast directly below theme selection', async ({ openPopup }) => {
  const page = await openPopup({ view: 'settings', viewport: { width: 360, height: 640 } });
  const theme = page.locator('#setting-select-theme');
  const contrast = page.locator('#setting-contrast');
  await expect(contrast).toBeVisible();
  await expect(theme.locator('#setting-contrast')).toBeVisible();
  await expect(contrast.getByRole('combobox', { name: 'Contrast level' })).toBeVisible();
  expect(
    await contrast.evaluate((node) =>
      node.previousElementSibling?.contains(document.querySelector('[aria-label="Select Theme"]'))
    )
  ).toBe(true);
  const reputation = page.locator('[data-virus-total-settings]');
  await expect(reputation.getByRole('button', { name: 'Edit' })).toBeAttached();
  const headings = await page
    .locator('#setting-select-theme, [data-virus-total-settings]')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const heading = node.querySelector('div.min-w-0 > div');
        return heading ? getComputedStyle(heading).fontSize : '';
      })
    );
  expect(new Set(headings).size).toBe(1);
});

test('mail preview contains a justified body without timestamp', async ({ openPopup }) => {
  const page = await openPopup({ view: 'mailbox', viewport: { width: 360, height: 640 } });
  await page.locator('#email-button-demo-seed-1').hover();
  const preview = page.locator('[data-mail-preview]');
  await expect(preview).toBeVisible();
  await expect(preview.locator('time')).toHaveCount(0);
  await expect(preview.locator('.line-clamp-6')).toHaveCSS('text-align', 'justify');
});

test.describe(() => {
  test.use({ legacyDemo: true });
  test('toast is above the floating navigation without covering the demo control', async ({
    openPopup,
  }) => {
    const page = await openPopup({ view: 'mailbox', viewport: { width: 360, height: 640 } });
    await page.locator('#button-copy-email').click();
    const toast = page.locator('[data-toast-container] > div').last();
    await expect(toast).toBeVisible();
    const toastBox = await toast.boundingBox();
    const demoBox = await page.locator('[data-demo-exit]').boundingBox();
    const navBox = await page.locator('.floating-nav').boundingBox();
    if (!toastBox || !demoBox || !navBox) throw new Error('Missing floating UI');
    expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(demoBox.y + 1);
    expect(toastBox.y + toastBox.height).toBeLessThan(navBox.y);
    // The 360px popup less the 8px frame and the navbar's 5px margin.
    expect(toastBox.x + toastBox.width).toBeLessThanOrEqual(347);
  });
});

test('horizontal tab scrolling selects the last tab in right-to-left layout', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page, 'تخطي الجولة');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () =>
    chrome.storage.local.set({ locale: 'ar', preferredLanguage: 'ar', language: 'ar' })
  );
  await page.goto(extensionUrl(extensionId, 'popup.html?view=organize'));
  const list = page
    .getByRole('tablist')
    .filter({ has: page.locator('[role="tab"][id$="-tab-filters"]') });
  await expect(list).toHaveCSS('direction', 'rtl');
  await list.evaluate((node) => {
    node.style.maxWidth = '150px';
  });
  await expect
    .poll(() => list.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeGreaterThan(0);
  await list.hover();
  await page.mouse.wheel(-1000, 0);
  await expect(page.locator('[role="tab"][id$="-tab-filters"]')).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('scrolling the message tab row selects the reached message', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 900, height: 720 });
  const subjects = [
    'First long message title',
    'Second long message title',
    'Third long message title',
    'Fourth long message title',
  ];
  await page.evaluate(async (titles) => {
    await chrome.storage.local.set({
      threadGrouping: false,
      'storedEmailsByAddress_demo-inbox-1': titles.map((subject, index) => ({
        id: `scroll-tab-${index}`,
        subject,
        from: 'sender@example.com',
        body_plain: 'Message content',
        received_at: Date.now() - index * 1000,
        original_inbox: 'demo.user@example.com',
      })),
    });
  }, subjects);
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  for (const [index, subject] of subjects.entries()) {
    await page.locator(`#email-button-scroll-tab-${index} [data-mail-subject]`).click();
    await expect(
      page.locator('[data-message-tabs]').getByRole('tab', { name: subject })
    ).toBeVisible();
  }
  const list = page.locator('[data-message-tabs] [role="tablist"]');
  await expect
    .poll(() => list.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeGreaterThan(0);
  await list.evaluate((node) => {
    node.scrollLeft = 0;
  });
  await page.locator('[data-message-tabs]').getByRole('tab', { name: subjects[0] }).click();
  const box = await list.boundingBox();
  if (!box) throw new Error('Missing message tabs');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(1000, 0);
  await expect(
    page.locator('[data-message-tabs]').getByRole('tab', { name: subjects[3] })
  ).toHaveAttribute('aria-selected', 'true');
});

test('horizontal wheel only acts on the hovered address and honors the saved direction', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  const row = page.locator('[data-address="demo.user@example.com"]');
  await expect(row).toBeVisible();
  await row.hover();
  await page.mouse.wheel(0, 100);
  await expect(page.getByRole('dialog', { name: 'Delete address' })).toHaveCount(0);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=settings'));
  const scrollSettings = page.locator('#setting-horizontal-row-scroll');
  await scrollSettings.getByRole('combobox', { name: 'Scroll left' }).click();
  await page.getByRole('option', { name: 'None' }).click();
  await scrollSettings.getByRole('combobox', { name: 'Scroll right' }).click();
  await page.getByRole('option', { name: 'Delete' }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        chrome.storage.local.get(['horizontalRowActionLeft', 'horizontalRowActionRight'])
      )
    )
    .toEqual({ horizontalRowActionLeft: 'none', horizontalRowActionRight: 'delete' });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  await row.hover();
  await page.mouse.wheel(-100, 0);
  await expect(page.getByRole('dialog', { name: 'Delete address' })).toHaveCount(0);
  await page.waitForTimeout(250); // Finish the first wheel gesture before starting another.
  await row.hover();
  await page.mouse.wheel(100, 0);
  const dialog = page.getByRole('dialog', { name: 'Delete address' });
  await expect(dialog).toContainText('demo.user@example.com');
});

test('tag and label duplicates open new drafts with their colors and blank names', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    const { addresses } = (await chrome.storage.local.get('addresses')) as { addresses: object[] };
    await chrome.storage.local.set({
      addresses: addresses.map((address) => ({
        ...address,
        tags: [{ name: 'Original tag', color: '#147b58' }],
      })),
      mailboxTagCatalog: [{ tag: 'Original tag', color: '#147b58' }],
      emailLabelCatalog: [{ name: 'Original label', color: '#1b7c74', icon: 'archive' }],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=organize'));
  await page.getByRole('button', { name: 'Duplicate' }).click();
  const tag = page.getByRole('dialog', { name: 'Create mailbox tag' });
  await expect(tag.getByRole('textbox').first()).toHaveValue('');
  await expect(tag.getByText('#147b58', { exact: true })).toBeVisible();
  await expect(tag.getByRole('checkbox', { name: 'demo.user@example.com' })).toBeChecked();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /Labels/ }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  const label = page.getByRole('dialog', { name: 'New label name' });
  await expect(label.getByRole('textbox').last()).toHaveValue('');
  await expect(label.locator('input[type="color"]')).toHaveValue('#1b7c74');
  await expect(label.getByRole('button', { name: 'Archive', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});

test('address status tabs and rows keep their 8px popup gutter', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    const { addresses } = await chrome.storage.local.get('addresses');
    const [initial] = addresses as Record<string, unknown>[];
    await chrome.storage.local.set({
      addresses: [
        initial,
        ...Array.from({ length: 12 }, (_, index) => ({
          ...initial,
          id: `gutter-${index}`,
          address: `gutter-${index}@example.com`,
          autoExtend: false,
        })),
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  const status = page.locator('[data-tour="manage-tabs"]');
  const tabs = status.getByRole('tab');
  const row = page.locator('[data-address="gutter-0@example.com"]');
  await expect(row).toBeVisible();
  const bounds = async (locator: typeof row) =>
    locator.evaluate((el) => {
      const { left, right } = el.getBoundingClientRect();
      return [Math.round(left), Math.round(right)];
    });
  await expect.poll(() => bounds(status)).toEqual([8, 352]);
  await expect.poll(() => bounds(row)).toEqual([8, 352]);
  const before = await bounds(tabs.first());
  await tabs.last().click();
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  expect(await bounds(tabs.first())).toEqual(before);
  await tabs.first().click();
  await row.getByRole('button', { name: 'More actions' }).click();
  await row.getByRole('button', { name: 'Open in Mailbox' }).click();
  await expect(page.locator('[data-address-trigger]')).toHaveAttribute(
    'title',
    /^gutter-0@example\.com/
  );
});

test('mailbox pills isolate the wheel, while the message row moves with a swipe', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() =>
    chrome.storage.local.set({ hideOtpLabels: false, threadGrouping: false })
  );
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const row = page.locator('#email-item-demo-seed-1');
  const pills = row.locator('[data-wheel-scroll]');
  await expect(pills).toBeVisible();
  await expect(pills).toHaveCSS('flex-wrap', 'nowrap');
  await expect(pills).toHaveCSS('scrollbar-width', 'none');
  // Force the one fixture pill to overflow so a real wheel event must scroll it.
  await pills.evaluate((element) => {
    element.style.width = '16px';
    const pill = element.querySelector<HTMLElement>('[role="button"]');
    if (pill) pill.style.minWidth = '60px';
  });
  expect(await pills.evaluate((element) => element.scrollWidth)).toBeGreaterThan(16);
  await pills.hover();
  await page.mouse.wheel(100, 0);
  await expect.poll(() => pills.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await expect(row).toBeVisible();
  await expect(row).toHaveCSS('translate', 'none');
  expect(
    await row.evaluate((element) => {
      element.querySelector('[data-mail-subject]')?.dispatchEvent(
        new WheelEvent('wheel', {
          deltaX: 40,
          bubbles: true,
          cancelable: true,
        })
      );
      return element.style.translate;
    })
  ).toBe('40px');
  await expect(row).toHaveCSS('translate', 'none');
  await row.locator('[data-star-btn]').dispatchEvent('click');
  await expect(row.locator('[data-starred-avatar]')).toBeVisible();
});
