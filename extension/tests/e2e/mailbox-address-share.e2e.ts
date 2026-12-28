import { dismissFirstRunTour, expect, test } from './fixtures';
import { SEEDED_ADDRESS } from './seed';

test('the mailbox Copy button copies the active seeded address', async ({ openPopup }) => {
  const page = await openPopup({ view: 'mailbox' });
  const address = page.locator('[data-address-trigger]');
  await expect(address).toHaveAttribute('aria-label', `Open account list: ${SEEDED_ADDRESS}`);

  // Capture the exact value without sharing the OS clipboard across test jobs.
  await page.evaluate(() => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          copied = value;
        },
        readText: async () => copied,
      },
    });
  });
  await page.getByRole('button', { name: 'Copy email address', exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(SEEDED_ADDRESS);
});

for (const supported of [true, false]) {
  test(`mailbox copy menu with native sharing ${supported ? 'available' : 'unavailable'}`, async ({
    openPopup,
  }) => {
    const page = await openPopup({
      view: 'mailbox',
      prepare: (page) =>
        page.addInitScript((supported) => {
          Object.defineProperty(navigator, 'canShare', {
            configurable: true,
            value: () => supported,
          });
          Object.defineProperty(navigator, 'share', {
            configurable: true,
            value: async ({ text, files }: ShareData) => {
              document.body.dataset.sharedAddress = text;
              document.body.dataset.shareActivation = String(navigator.userActivation.isActive);
              if (files?.[0]) {
                document.body.dataset.sharedImage = files[0].type;
                document.body.dataset.sharedImageSize = String(files[0].size);
              }
            },
          });
        }, supported),
    });

    const options = page.getByRole('button', { name: 'Sharing options' });
    const copy = page.getByRole('button', { name: 'Copy email address', exact: true });
    const qr = page.getByRole('button', { name: 'Show QR code' });
    await expect(options).toBeVisible();
    await expect(qr).toBeVisible();
    await expect(copy).toHaveCSS('border-top-right-radius', '0px');
    await expect(copy).toHaveCSS('border-bottom-right-radius', '0px');
    await expect(options).toHaveCSS('border-top-left-radius', '0px');
    await expect(options).toHaveCSS('border-bottom-left-radius', '0px');
    await expect
      .poll(async () => {
        const arrowBox = await options.boundingBox();
        const copyBox = await copy.boundingBox();
        const qrBox = await qr.boundingBox();
        return (
          !!arrowBox &&
          !!copyBox &&
          !!qrBox &&
          arrowBox.x + arrowBox.width <= qrBox.x &&
          arrowBox.x - copyBox.x - copyBox.width >= 2 &&
          arrowBox.height === copyBox.height
        );
      })
      .toBe(true);

    await options.press('ArrowDown');
    const item = page.getByRole('menuitem', {
      name: supported ? 'Share address' : 'Native sharing unavailable',
    });
    await expect(item).toBeFocused();
    const menuBox = await page.getByRole('menu', { name: 'Sharing options' }).boundingBox();
    const itemBox = await item.boundingBox();
    const viewport = page.viewportSize();
    if (!menuBox || !itemBox || !viewport) throw new Error('Sharing menu layout unavailable');
    expect(menuBox.width).toBeLessThan(viewport.width - 16);
    expect(menuBox.width - itemBox.width).toBeLessThan(32);
    if (supported) {
      await item.press('Enter');
      await expect(page.locator('body')).toHaveAttribute('data-shared-address', SEEDED_ADDRESS);
      await expect(page.locator('body')).toHaveAttribute('data-share-activation', 'true');
    } else {
      await expect(item).toBeDisabled();
      await item.press('Enter');
      await expect(page.locator('body')).not.toHaveAttribute('data-shared-address');
      await page.keyboard.press('Escape');
    }
    await expect(item).toHaveCount(0);
    await expect(options).toBeFocused();

    await qr.click();
    const dialog = page.getByRole('dialog', { name: 'QR code' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('#button-qr-download')).toBeEnabled();
    await expect(
      dialog.getByRole('button', { name: 'Copy QR image' }).locator('svg:first-child')
    ).toBeVisible();
    const shareQr = dialog.getByRole('button', { name: 'Share QR image' });
    if (supported) {
      await expect(shareQr.locator('svg:first-child')).toBeVisible();
      await shareQr.click();
      await expect(page.locator('body')).toHaveAttribute('data-shared-image', 'image/png');
      await expect(page.locator('body')).toHaveAttribute('data-shared-image-size', /^[1-9]\d+$/);
      await expect(page.locator('body')).toHaveAttribute('data-share-activation', 'true');
    } else {
      await expect(shareQr).toHaveCount(0);
    }
  });
}

test('mailbox layout menu closes and reopens from the floating row', async ({
  extensionPage: page,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await dismissFirstRunTour(page);
  const layout = page
    .locator('[data-mailbox-controls]')
    .getByRole('button', { name: 'List layout', exact: true });
  const menu = page.getByRole('menu').filter({ hasText: 'Show favicons' });
  await expect(layout).toBeVisible();
  await expect(page.getByText('Verify', { exact: true })).toBeVisible();
  for (let attempt = 0; attempt < 2; attempt++) {
    await layout.click();
    await expect(menu).toBeVisible();
    await layout.click();
    await expect(menu).toHaveCount(0);
  }
  await layout.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(layout).toBeFocused();
});

test('View all in the recent-email header opens the address mailbox', async ({ openPopup }) => {
  const page = await openPopup({ view: 'addresses' });
  await dismissFirstRunTour(page);
  await page.locator('[data-row-primary]').filter({ hasText: SEEDED_ADDRESS }).click();
  const recent = page.getByRole('heading', { name: 'Recent emails' });
  const lifecycle = page.locator('[data-address-stats="lifecycle"]');
  const viewAll = page.getByRole('button', { name: 'View all', exact: true });
  await expect(recent).toBeVisible();
  await expect(lifecycle).toBeVisible();
  const [recentBox, lifecycleBox, viewAllBox] = await Promise.all([
    recent.boundingBox(),
    lifecycle.boundingBox(),
    viewAll.boundingBox(),
  ]);
  expect(
    recentBox &&
      lifecycleBox &&
      viewAllBox &&
      recentBox.y < lifecycleBox.y &&
      recentBox.x < viewAllBox.x
  ).toBe(true);
  await viewAll.click();
  await expect(page.getByRole('tab', { name: /^Inbox/ })).toBeVisible();
  // The address page, with the same subject, has left once this passes.
  await expect(recent).toHaveCount(0);
  await expect(page.getByText('Your verification code', { exact: true })).toBeVisible();
});
