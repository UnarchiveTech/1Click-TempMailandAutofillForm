import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('clicking the Identities search bar opens a search screen that closes cleanly', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  // The bottom bar only shows once there is an account.
  await page.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'createAddress', provider: 'guerrilla' })
  );
  await page.goto(extensionUrl(extensionId, 'popup.html?view=identities'));
  const search = page.locator('[data-identity-search] input');
  const tabs = page.getByRole('tab', { name: 'Identities' });
  const bottomBar = page.locator('.bottom-nav-container');
  const back = page.locator('[data-identity-search]').getByRole('button', { name: 'Back' });

  await expect(tabs).toBeVisible();
  await expect(bottomBar).toBeVisible();

  // Focus alone, as from the Tab key, leaves the page as it is.
  await search.focus();
  await expect(back).toBeHidden();
  await search.blur();

  await search.click();
  await expect(back).toBeVisible();
  await expect(tabs).toBeHidden();
  await expect(bottomBar).toBeHidden();
  await search.fill('nothing-matches-this');

  await page.keyboard.press('Escape');
  await expect(back).toBeHidden();
  await expect(tabs).toBeVisible();
  await expect(bottomBar).toBeVisible();
  await expect(search).toHaveValue('');

  await search.click();
  await back.click();
  await expect(back).toBeHidden();
  await expect(tabs).toBeVisible();
});
