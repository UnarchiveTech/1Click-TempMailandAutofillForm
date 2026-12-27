import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('demo mode cannot be toggled again while a transition is pending', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.goto(extensionUrl(extensionId, 'app.html?view=settings'));
  const toggle = page.getByRole('switch', { name: 'Demo mode', exact: true });
  await expect(toggle).toBeVisible();
  await page.evaluate(() => {
    const original = chrome.storage.local.set.bind(chrome.storage.local);
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    (window as unknown as { releaseDemoWrite: () => void }).releaseDemoWrite = release;
    chrome.storage.local.set = async (items: Record<string, unknown>) => {
      if ('demoModeSession_v1' in items) await pending;
      return original(items);
    };
  });
  await toggle.click();
  await expect(toggle).toBeDisabled();
  await page.evaluate(() =>
    (window as unknown as { releaseDemoWrite: () => void }).releaseDemoWrite()
  );
  // Successful entry opens the demo mailbox and removes the old Settings view.
  await expect(page.locator('[data-demo-exit]')).toBeVisible({ timeout: 20_000 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=settings'));
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(toggle).toBeEnabled({ timeout: 20_000 });
});
