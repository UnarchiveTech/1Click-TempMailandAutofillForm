import en from '../../src/locales/en.json' with { type: 'json' };
import { expect, test } from './fixtures';

test('SPA navigation and rule-tab changes keep the current rule action registered', async ({
  extensionPage: page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const more = page.getByRole('button', { name: en.nav.more, exact: true });
  await more.focus();
  await more.press('Enter');
  await page
    .getByRole('group', { name: en.nav.moreMenu, exact: true })
    .getByRole('button', { name: en.nav.automation, exact: true })
    .click();
  const addRule = page.getByRole('button', { name: en.automation.ruleAdd, exact: true });
  await expect(addRule).toBeVisible();
  await addRule.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const tabs = page.getByRole('tablist').first().getByRole('tab');
  await tabs.nth(1).click();
  await tabs.nth(0).click();
  await expect(addRule).toBeVisible();
  await addRule.click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('return-focus handling opens the pending sender review and closing it retains the queue', async ({
  extensionPage: page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'return-review',
          from: 'news@example.com',
          subject: 'Sender update',
          body_html:
            '<a href="https://api.guerrillamail.com/__e2e__/return-unsubscribe">Unsubscribe</a>',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  });
  await page.reload();
  await page.locator('#email-button-return-review').click();
  await context.route('https://api.guerrillamail.com/__e2e__/return-unsubscribe', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Sender page</h1>' })
  );
  const opened = context.waitForEvent('page');
  await page.locator('[data-unsubscribe-badge]').first().click();
  const sender = await opened;
  await expect(sender).toHaveURL('https://api.guerrillamail.com/__e2e__/return-unsubscribe');
  // Explicit events exercise the handler contract identically in the API
  // preview lanes; they do not claim native browser popup focus fidelity.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await sender.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const dialog = page.getByRole('dialog', { name: en.postUnsubscribe.title });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: en.common.close, exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(
    await page.evaluate(
      async () =>
        (await chrome.storage.local.get('postUnsubscribeReviews_v1')).postUnsubscribeReviews_v1
    )
  ).toHaveLength(1);
});
