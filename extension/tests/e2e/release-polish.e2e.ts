import { writeFile } from 'node:fs/promises';
import en from '../../src/locales/en.json' with { type: 'json' };
import { expect, readStoredTestMail, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('date filters keep native ISO values and request uppercase locale segments', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=autofill'));
  await page.locator('#button-identities-filter').click();
  const field = page.locator('#id-filter-dob-from');
  await field.scrollIntoViewIfNeeded();
  await expect(field).toBeVisible();
  await expect(field).toHaveCSS('text-transform', 'uppercase');
  await page.screenshot({ path: info.outputPath('date-filter-empty.png'), animations: 'disabled' });
  await field.fill('2000-10-22');
  await expect(field).toHaveValue('2000-10-22');
});

test('wide email tables scroll with the keyboard without widening the popup', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'wide-receipt',
          from: 'receipts@example.com',
          subject: 'Wide receipt',
          body_html:
            '<table style="min-width:1200px"><tr><td>Receipt item</td><td>Order total</td></tr></table>',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  });
  await page.reload();
  await page.locator('#email-button-wide-receipt').click();
  const table = page.getByRole('region', { name: en.emailRendering.scrollTable });
  await expect(table).toBeVisible();
  await table.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => table.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.screenshot({ path: info.outputPath('wide-email-table.png'), animations: 'disabled' });
});

test('unsubscribe return and persisted mailbox review preserve unchecked and unrelated messages', async ({
  extensionPage: page,
  extensionId,
  context,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'unsubscribe-first',
          from: 'News <news@example.com>',
          subject: ' First newsletter ',
          body_html: '<a href="https://api.guerrillamail.com/__e2e__/unsubscribe">Unsubscribe</a>',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
        {
          id: 'unsubscribe-second',
          from: 'offers@example.com',
          subject: 'Second newsletter',
          received_at: Date.now() - 1000,
          original_inbox: 'demo.user@example.com',
        },
        {
          id: 'unsubscribe-other',
          from: 'offers@other.example.com',
          subject: 'Other sender',
          received_at: Date.now() - 2000,
          original_inbox: 'demo.user@example.com',
        },
      ],
      stripsEdgeCollapsed: false,
    });
  });
  await page.reload();
  await page.locator('#email-button-unsubscribe-first').click();
  await context.route('https://api.guerrillamail.com/__e2e__/unsubscribe', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Sender unsubscribe page</h1>' })
  );
  const opened = context.waitForEvent('page');
  await page.locator('[data-unsubscribe-badge]').first().click();
  const destination = await opened;
  await expect(destination).toHaveURL('https://api.guerrillamail.com/__e2e__/unsubscribe');
  await destination.close();
  await page.bringToFront();
  // Reopening simulates a popup that closed when the sender tab opened.
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const dock = page.locator('[data-strip-dock]');
  const reviewTab = dock.getByRole('tab', { name: new RegExp(en.postUnsubscribe.strip) });
  const sender = dock.getByRole('button', { name: 'example.com', exact: true });
  // isVisible() does not wait, so wait for the dock to show either one first.
  await expect(reviewTab.or(sender).first()).toBeVisible();
  if (await reviewTab.isVisible()) await reviewTab.click();
  await sender.click();
  const dialog = page.getByRole('dialog', { name: en.postUnsubscribe.title });
  await expect(dialog.getByRole('checkbox')).toHaveCount(3);
  await expect(
    dialog.getByRole('checkbox', { name: 'First newsletter', exact: true })
  ).toBeChecked();
  await expect(
    dialog.getByRole('checkbox', { name: 'Second newsletter', exact: true })
  ).toBeChecked();
  await dialog.getByRole('checkbox', { name: 'Second newsletter', exact: true }).uncheck();
  await page.screenshot({ path: info.outputPath('post-unsubscribe.png'), animations: 'disabled' });
  await dialog.getByRole('button', { name: en.common.archive, exact: true }).click();
  await expect(dialog).toBeHidden();
  const stored = await page.evaluate(() => chrome.storage.local.get('postUnsubscribeReviews_v1'));
  const messages = await readStoredTestMail(page);
  expect(messages.map((message) => message.id)).toEqual(
    expect.arrayContaining(['unsubscribe-first', 'unsubscribe-second', 'unsubscribe-other'])
  );
  expect(messages.find((message) => message.id === 'unsubscribe-first')?.local_archived).toBe(true);
  expect(
    messages.find((message) => message.id === 'unsubscribe-second')?.local_archived
  ).toBeFalsy();
  expect(
    messages.find((message) => message.id === 'unsubscribe-other')?.local_archived
  ).toBeFalsy();
  expect(stored.postUnsubscribeReviews_v1).toEqual([]);
});

test('mailbox rules show their contextual Add rule action on first entry and after navigation', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  for (const view of ['automation', 'settings', 'automation']) {
    await page.goto(extensionUrl(extensionId, `popup.html?view=${view}`));
    if (view === 'automation') {
      const addRule = page.getByRole('button', { name: en.automation.ruleAdd, exact: true });
      await expect(addRule).toBeVisible();
      await addRule.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
    }
  }
  await page.screenshot({
    path: info.outputPath('automation-first-entry.png'),
    animations: 'disabled',
  });
});

test('page gutters and headers are measured from the rendered UI', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const measurements = [];
  for (const view of [
    'mailbox',
    'addresses',
    'autofill',
    'organize',
    'automation',
    'analytics',
    'settings',
  ]) {
    await page.goto(extensionUrl(extensionId, `popup.html?view=${view}`));
    await page.waitForFunction(() => !new URL(location.href).searchParams.has('view'));
    const active = page.locator('.view-crossfade:not([inert])');
    await expect(active).toBeVisible();
    const metrics = await active.evaluate((root) => {
      const shell = root.closest('.page-inset, .page-inset-wide');
      const style = shell ? getComputedStyle(shell) : null;
      const body = root.querySelector('.scroll-body-framed');
      const edge = root.querySelector('.scroll-edge');
      return {
        left: style?.paddingLeft,
        right: style?.paddingRight,
        bodyTop: body ? getComputedStyle(body).paddingTop : null,
        headerTop: edge ? getComputedStyle(edge).paddingTop : null,
      };
    });
    expect(metrics.left).toBe('8px');
    expect(metrics.right).toBe('8px');
    if (metrics.headerTop !== null) expect(metrics.headerTop).toBe('8px');
    if (metrics.bodyTop !== null) expect(metrics.bodyTop).toBe('8px');
    measurements.push({ view, ...metrics });
    await page.screenshot({ path: info.outputPath(`padding-${view}.png`), animations: 'disabled' });
  }
  await writeFile(
    info.outputPath('padding-measurements.json'),
    JSON.stringify(measurements, null, 2)
  );
  await info.attach('rendered-padding', {
    body: JSON.stringify(measurements, null, 2),
    contentType: 'application/json',
  });
});
