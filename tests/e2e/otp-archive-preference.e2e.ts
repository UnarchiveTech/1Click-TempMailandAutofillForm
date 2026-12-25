import en from '../../src/locales/en.json' with { type: 'json' };
import { expect, readStoredTestMail, test } from './fixtures';
import { extensionUrl } from './preview-harness';

// Use the offline inbox so the mail is available independently of provider uptime.
test.use({ legacyDemo: true });

test('mail retention guidance shares the mailbox notification strip', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.evaluate(async () => {
    const key = 'storedEmailsByAddress_demo-inbox-1';
    const stored = await chrome.storage.local.get(key);
    await chrome.storage.local.set({
      emailRetentionDays: 30,
      mailCleanupSettings: { action: 'archive' },
      [key]: [
        ...stored[key],
        {
          ...stored[key][0],
          id: 'old-retention-message',
          received_at: Date.now() - 31 * 86_400_000,
        },
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const dock = page.locator('[data-strip-dock]');
  await dock.getByRole('tab', { name: en.settings.emailRetention }).click();
  const prompt = en.inbox.retentionCleanupPrompt.replace('{count}', '1');
  await expect(dock.getByRole('tabpanel')).toContainText(prompt);
  await dock.getByRole('button', { name: en.common.close, exact: true }).click();
  await expect(dock.getByRole('tab', { name: en.settings.emailRetention })).toHaveCount(0);
});

test('Settings starts off and declining the first copy strip survives reopening', async ({
  extensionId,
  extensionPage: page,
}) => {
  await page.goto(extensionUrl(extensionId, 'popup.html?view=settings'));
  await expect(
    page.getByRole('switch', { name: en.automation.autoArchiveOnCopyOtp })
  ).toHaveAttribute('aria-checked', 'false');
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));

  const copy = page.locator('#otp-badge-demo-seed-1');
  await copy.click();
  const dock = page.locator('[data-strip-dock]');
  const offer = dock.getByRole('tab', { name: en.automation.autoArchiveOnCopyOtp });
  await offer.click();
  const strip = dock.locator('[data-otp-archive-offer]');
  await expect(strip).toContainText(en.automation.otpArchiveOffer);
  expect(
    (await readStoredTestMail(page)).find((mail) => mail.id === 'demo-seed-1')?.local_archived
  ).toBeFalsy();
  await strip.getByRole('button', { name: en.automation.otpArchiveKeepOff }).click();
  await expect(offer).toHaveCount(0);

  await page.reload();
  await copy.click();
  await expect(
    page.locator('[data-toast-container] p').filter({ hasText: en.inbox.otpCopied })
  ).toBeVisible();
  await expect(offer).toHaveCount(0);
  expect(
    (await readStoredTestMail(page)).find((mail) => mail.id === 'demo-seed-1')?.local_archived
  ).toBeFalsy();
});

test('the reader offers consent without archiving until a later copy', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.getByText('Your verification code', { exact: true }).click();
  const copy = page.getByRole('button', { name: 'OTP: 482901', exact: true }).last();
  await copy.click();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { automationRules } = await chrome.storage.local.get('automationRules');
        return automationRules?.otpArchiveConsent;
      })
    )
    .toBe('offered');
  await expect(page.locator('[data-otp-archive-offer]')).toHaveCount(0);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const dock = page.locator('[data-strip-dock]');
  const offer = dock.getByRole('tab', { name: en.automation.autoArchiveOnCopyOtp });
  await offer.click();
  const strip = dock.locator('[data-otp-archive-offer]');
  await expect(strip).toContainText(en.automation.otpArchiveOffer);
  await strip.getByRole('button', { name: en.automation.otpArchiveEnable }).click();
  await expect(offer).toHaveCount(0);
  expect(
    (await readStoredTestMail(page)).find((mail) => mail.id === 'demo-seed-1')?.local_archived
  ).toBeFalsy();

  await page.getByText('Your verification code', { exact: true }).click();
  await copy.click();
  await expect
    .poll(
      async () =>
        (await readStoredTestMail(page)).find((mail) => mail.id === 'demo-seed-1')?.local_archived
    )
    .toBe(true);
});
