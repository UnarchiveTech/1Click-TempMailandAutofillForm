import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('settings groups retain controls and vault remains accessible when autofill is off', async ({
  openPopup,
}, info) => {
  const page = await openPopup({ view: 'settings' });
  await dismissFirstRunTour(page);
  const section = (name: string) => page.locator(`section[data-settings-section="${name}"]`);
  await expect(section('privacy').locator('#setting-autocopy')).toHaveCount(1);
  await expect(section('privacy').locator('#setting-vault-lock')).toHaveCount(1);
  await expect(section('privacy').locator('[data-virus-total-settings]')).toHaveCount(1);
  await expect(section('verification').locator('#setting-verification-time-limit')).toHaveCount(1);
  await expect(section('reading').locator('#setting-subpage-toolbar')).toHaveCount(1);
  await expect(section('reading').getByText('Email Preview Style', { exact: true })).toBeVisible();
  await expect(section('mail').getByText('Auto-Refresh Interval', { exact: true })).toBeVisible();
  await expect(section('mail').locator('#setting-mail-retention')).toHaveCount(1);
  const autofill = page.getByRole('switch', { name: 'Autofill feature', exact: true });
  await autofill.scrollIntoViewIfNeeded();
  await autofill.click();
  await expect(autofill).toHaveAttribute('aria-checked', 'false');
  const vault = section('privacy').locator('#setting-vault-lock');
  expect(await vault.evaluate((element) => !!element.closest('[inert]'))).toBe(false);
  await expect(vault.getByRole('button', { name: 'Master Password', exact: true })).toBeEnabled();
  expect(
    await section('autofill').locator('.autofill-options').getAttribute('inert')
  ).not.toBeNull();
  await vault.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('privacy-360x600.png'), animations: 'disabled' });
});

test('search finds the vault itself and does not offer an unrelated group toggle', async ({
  openPopup,
}, info) => {
  const page = await openPopup({ view: 'settings' });
  const input = page.getByRole('textbox', { name: 'Search settings' });
  await input.click();
  await input.fill('vault');
  const results = page.getByRole('listbox', { name: 'Search settings' });
  await expect(results).toBeVisible();
  await expect(results.getByRole('option', { name: /Vault Security/ })).toBeVisible();
  await expect(results.getByRole('option', { name: /Filling Behavior/ })).toHaveCount(0);
  await expect(results.getByRole('option', { name: /Smart notifications/ })).toHaveCount(0);
  await expect(results.getByRole('switch')).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath('vault-search-360x600.png'),
    animations: 'disabled',
  });
  await input.fill('Renewal failure behavior');
  await expect(results.getByRole('option', { name: /Address Behaviour/ })).toBeVisible();
  await expect(results.getByRole('switch')).toHaveCount(0);
  await input.click();
  await input.fill('Voice search button');
  const quickSwitch = results.getByRole('switch', { name: 'Voice search button' });
  await expect(quickSwitch).toBeVisible();
  await quickSwitch.click();
  await expect(page.locator('#setting-search-voice').getByRole('switch')).toHaveAttribute(
    'aria-checked',
    'false'
  );
});

for (const width of [360, 1440]) {
  test(`section tracking and card layout at ${width}`, async ({
    extensionPage: page,
    extensionId,
  }, info) => {
    await page.setViewportSize({ width, height: width === 360 ? 600 : 900 });
    await page.goto(
      extensionUrl(extensionId, `${width === 360 ? 'popup' : 'app'}.html?view=settings`)
    );
    await expect(page.locator('[data-spy-id]')).toHaveCount(6);
    // Six tabs cover every section: [section, the tab that stays active for it].
    for (const [id, tab] of [
      ['appearance', 'appearance'],
      ['mail', 'mail'],
      ['verification', 'mail'],
      ['reading', 'mail'],
      ['autofill', 'autofill'],
      ['privacy', 'privacy'],
    ]) {
      const section = page.locator(`section[data-settings-section="${id}"]`);
      await section.evaluate((element) =>
        element.scrollIntoView({ block: 'start', behavior: 'instant' })
      );
      await expect(page.locator(`[data-spy-id="${tab}"]`)).toHaveAttribute('aria-current', 'true');
    }
    const autofill = page.getByRole('switch', { name: 'Autofill feature', exact: true });
    const card = autofill.locator('xpath=ancestor::*[@data-settings-card][1]');
    if (width === 1440) {
      const height = await card.evaluate((element) => element.getBoundingClientRect().height);
      expect(height).toBeLessThan(220);
    }
    await page.screenshot({
      path: info.outputPath(`settings-${width}.png`),
      animations: 'disabled',
    });
    await page.locator('[data-spy-id="mail"]').click();
    await expect
      .poll(() =>
        page.locator('[data-settings-section="mail"]').evaluate((element) => {
          const root = element.closest('.settings-scroll');
          if (!root) return Infinity;
          return Math.abs(element.getBoundingClientRect().top - root.getBoundingClientRect().top);
        })
      )
      .toBeLessThan(20);
  });
}

test('shared section navigation still tracks Activity', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=analytics'));
  const section = page.locator('#activity-section-performance');
  await expect(section).toBeVisible();
  await section.evaluate((element) =>
    element.scrollIntoView({ block: 'start', behavior: 'instant' })
  );
  await expect(page.locator('[data-spy-id="performance"]')).toHaveAttribute('aria-current', 'true');
});

for (const language of ['de', 'ar']) {
  test(`reading controls fit the ${language} popup`, async ({
    extensionPage: page,
    extensionId,
  }, info) => {
    await page.setViewportSize({ width: 360, height: 600 });
    await page.evaluate(
      async (locale) => chrome.storage.local.set({ locale, preferredLanguage: locale }),
      language
    );
    await page.goto(extensionUrl(extensionId, 'popup.html?view=settings'));
    const reading = page.locator('[data-settings-section="reading"]');
    await expect(reading).toBeVisible();
    await reading.evaluate((element) =>
      element.scrollIntoView({ block: 'start', behavior: 'instant' })
    );
    await expect(page.locator('[data-spy-id="mail"]')).toHaveAttribute('aria-current', 'true');
    expect(await reading.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true
    );
    const selectedLabel = reading.getByRole('combobox').nth(1).locator('span').first();
    await expect(selectedLabel).not.toHaveText('');
    expect(
      await selectedLabel.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`reading-${language}-360x600.png`),
      animations: 'disabled',
    });
  });
}
