import en from '../../src/locales/en.json' with { type: 'json' };
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';
import { screenshotsEnabled } from './screenshot-policy';

test('600px popup decodes subjects and bodies and keeps selection actions by the selected text', async ({
  extensionPage: page,
}, info) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      showImages: false,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'entities',
          from: 'shop@example.com',
          subject: ' Don&rsquo;t pay &euro;4 &mdash; &copy; ',
          body_plain: 'Don&rsquo;t pay &euro;4 &mdash; &copy; &amp;lt;script&amp;gt;',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  });
  await page.reload();
  await page.locator('#email-button-entities').click();
  await expect(page.locator('[data-message-header]')).toContainText('Don’t pay €4 — ©');
  await expect(page.locator('.email-body')).toContainText('Don’t pay €4 — © &lt;script&gt;');
  for (const shadow of [false, true]) {
    if (shadow)
      await page.locator('.email-body .plain-text-email').dblclick({ position: { x: 20, y: 10 } });
    const selectionRect = await page.evaluate((insideShadow) => {
      const root = insideShadow
        ? document.querySelector('.email-body')?.shadowRoot
        : document.querySelector('[data-message-header]');
      const element = insideShadow
        ? root?.querySelector('.plain-text-email')
        : root?.querySelector('[title]');
      if (!element?.firstChild) throw new Error('Missing text selection target');
      const range = document.createRange();
      range.setStart(element.firstChild, 0);
      range.setEnd(element.firstChild, 8);
      const selection = window.getSelection();
      if (!insideShadow) {
        selection?.removeAllRanges();
        selection?.setBaseAndExtent(element.firstChild, 0, element.firstChild, 8);
      }
      document.dispatchEvent(new Event('selectionchange'));
      const rect = range.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    }, shadow);
    const toolbar = page.locator('[data-message-selection-toolbar]');
    await info.attach(`selection-api-${shadow ? 'body' : 'subject'}`, {
      contentType: 'application/json',
      body: JSON.stringify(
        await page.evaluate(() => {
          const selection = window.getSelection();
          const root = document.querySelector('.email-body')?.shadowRoot;
          const api = selection as Selection & {
            getComposedRanges?: (options: { shadowRoots: ShadowRoot[] }) => StaticRange[];
          };
          const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
          const composed = root ? api.getComposedRanges?.({ shadowRoots: [root] })?.[0] : null;
          return {
            text: selection?.toString(),
            collapsed: selection?.isCollapsed,
            count: selection?.rangeCount,
            anchor: selection?.anchorNode?.nodeName,
            anchorRoot: selection?.anchorNode?.getRootNode().nodeName,
            range: range
              ? {
                  start: range.startContainer.nodeName,
                  end: range.endContainer.nodeName,
                  startRoot: range.startContainer.getRootNode().nodeName,
                }
              : null,
            composed: composed
              ? {
                  start: composed.startContainer.nodeName,
                  end: composed.endContainer.nodeName,
                  startRoot: composed.startContainer.getRootNode().nodeName,
                }
              : null,
            active: document.activeElement?.outerHTML.slice(0, 180),
          };
        })
      ),
    });
    await expect(toolbar).toBeVisible();
    await expect
      .poll(async () => {
        const box = await toolbar.boundingBox();
        return (
          !!box &&
          box.height <= 42 &&
          box.x >= 7 &&
          box.x + box.width <= 353 &&
          box.y >= 7 &&
          box.y + box.height <= 593 &&
          (Math.abs(box.y + box.height - selectionRect.top) <= 9 ||
            Math.abs(box.y - selectionRect.bottom) <= 9)
        );
      })
      .toBe(true);
    if (screenshotsEnabled) {
      const png = await page.screenshot({
        path: info.outputPath(`selection-${shadow ? 'body' : 'subject'}-360x600.png`),
        animations: 'disabled',
      });
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([360, 600]);
    } else {
      expect(await page.evaluate(() => [innerWidth, innerHeight])).toEqual([360, 600]);
    }
    if (shadow)
      await toolbar.getByRole('button', { name: en.inbox.searchMailbox, exact: true }).click();
    else {
      await toolbar.focus();
      await toolbar.press('Escape');
    }
  }
});

test('media links form a bounded gallery with one counted title and no automatic media loads', async ({
  extensionPage: page,
  context,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const mediaRequests: string[] = [];
  await context.route('https://media.example.test/**', (route) => {
    mediaRequests.push(route.request().url());
    return route.abort();
  });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      showImages: false,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'gallery',
          from: 'gallery@example.com',
          subject: 'Gallery',
          body_html:
            '<p>Media files</p>' +
            [1, 2, 3, 4]
              .map((n) => `<img src="https://media.example.test/photo${n}.png">`)
              .join(''),
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  });
  await page.reload();
  await page.locator('#email-button-gallery').click();
  await page
    .locator('[data-message-header]')
    .getByRole('button', { name: en.inbox.mediaLinks, exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: `${en.inbox.mediaLinks} (4)`, exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading')).toHaveCount(1);
  const tiles = dialog.locator('[data-email-link]');
  await expect(tiles).toHaveCount(4);
  const boxes = [];
  for (const tile of await tiles.all()) {
    const box = await tile.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error('Gallery tile has no rendered bounds');
    boxes.push(box);
  }
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(1);
  expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
  expect(boxes.every((box) => box.x >= 0 && box.x + box.width <= 360)).toBe(true);
  expect(mediaRequests).toEqual([]);
  await page.screenshot({
    path: info.outputPath('media-gallery-360x600.png'),
    animations: 'disabled',
  });
});

test('clipboard countdown lives inside a mailbox strip tab', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      clipboardPurgeQueue: [
        { hash: 'countdown-fixture', copiedAt: Date.now(), purgeAt: Date.now() + 60_000 },
      ],
      stripsEdgeCollapsed: false,
    });
  });
  const dock = page.locator('[data-strip-dock]');
  await dock.getByRole('tab', { name: en.privacy.clipboardTitle, exact: true }).click();
  await expect(dock.locator('[data-clipboard-countdown]')).toContainText(
    'Automatic clipboard clear in'
  );
  await expect(page.locator('[data-clipboard-countdown]')).toHaveCount(1);
  await page.screenshot({
    path: info.outputPath('clipboard-strip-360x600.png'),
    animations: 'disabled',
  });
});

test('first-visit guides are local to each page and do not repeat after dismissal', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      demoMode: false,
      pendingProductTour: false,
      productTourCompleted: true,
      pageTourHistory: {},
    });
  });
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  const tour = page.getByRole('dialog', {
    name: en.productTour.steps.manageAddresses.title,
    exact: true,
  });
  await expect(tour).toBeVisible();
  await page.screenshot({
    path: info.outputPath('addresses-page-tour-360x600.png'),
    animations: 'disabled',
  });
  await tour.getByRole('button', { name: en.productTour.skip, exact: true }).click();
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  await expect(page.locator('[data-address]')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=analytics'));
  await expect(page.getByRole('dialog', { name: en.nav.activity, exact: true })).toBeVisible();
  const history = await page.evaluate(
    async () => (await chrome.storage.local.get('pageTourHistory')).pageTourHistory
  );
  expect(history.addresses).toBe(1);
  expect(history.analytics).toBe(1);
});

test('default identity keeps only its avatar mark; order is in Filters; More is above its navbar', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      selectedIdentityId: 'default-fixture',
      identities: [
        {
          id: 'default-fixture',
          name: 'Default identity',
          firstNames: 'Test',
          lastNames: 'User',
          useRandomPassword: true,
          createdAt: Date.now(),
          isDefault: true,
        },
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=autofill'));
  const row = page.locator('[data-selectable-row="default-fixture"]');
  await expect(row).toBeVisible();
  await expect(row).not.toHaveClass(/row-surface-(selected|active)/);
  await expect(row.locator('.sr-only').filter({ hasText: en.identities.defaultBadge })).toHaveCount(
    1
  );
  await page.screenshot({
    path: info.outputPath('identity-idle-360x600.png'),
    animations: 'disabled',
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  await expect(page.locator('#addresses-sort')).toHaveCount(0);
  await page.locator('#button-addresses-filter').click();
  await expect(page.locator('#addresses-sort')).toBeVisible();
  await page.keyboard.press('Escape');
  const more = page.getByRole('button', { name: en.nav.more, exact: true });
  await more.focus();
  await more.press('Enter');
  const menu = page.locator('.more-menu-nav');
  await expect(menu).toBeVisible();
  const navBox = await page.locator('nav[data-tour="footer-nav"]').boundingBox();
  const menuBox = await menu.boundingBox();
  expect(navBox).not.toBeNull();
  expect(menuBox).not.toBeNull();
  if (!navBox || !menuBox) throw new Error('Missing floating navbar or menu');
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(navBox.y);
  // Viewport clamping can limit centering when the navbar is near an edge.
  const intended = Math.max(
    8,
    Math.min(navBox.x + (navBox.width - menuBox.width) / 2, 352 - menuBox.width)
  );
  expect(Math.abs(menuBox.x - intended)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath('more-menu-360x600.png'), animations: 'disabled' });
});

test('wide Automation and Organize keep their tabs in their own surfaces', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() =>
    chrome.storage.local.set({ uiDensity: 'expanded', sidebarCollapsed: false })
  );
  await page.goto(extensionUrl(extensionId, 'app.html?view=automation'));
  const automation = page.locator('[data-sidebar-nav-item="automation"]');
  await expect(automation.locator('[data-sidebar-disclosure]')).toHaveCount(0);
  await expect(page.getByRole('tablist', { name: en.nav.automation })).toBeVisible();
  await page.locator('[data-sidebar-nav-item="organize"] [data-sidebar-destination]').click();
  await expect(page.locator('[data-sidebar-submenu="organize"]')).toHaveCount(0);
  await expect(page.getByRole('tablist', { name: en.nav.organize })).toBeVisible();
});

test('an empty HTML message shows a notice and can be starred from the reader toolbar', async ({
  extensionPage: page,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'blank-html',
          from: 'sender@example.com',
          subject: 'Blank message',
          body_html: '<div><p>&nbsp;<br></p></div>',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  });
  await page.reload();
  await page.locator('#email-button-blank-html').click();
  await expect(page.locator('.email-body')).toContainText('This message has no body content.');
  await expect(
    page.locator('[data-message-header]').getByRole('button', { name: 'Star', exact: true })
  ).toHaveCount(0);
  await expect(page.locator('#button-create-rule')).toHaveCount(0);
  const star = page.locator('#button-star-message');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
});
