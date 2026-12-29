import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Locator, Page } from 'playwright';
import { ACTIVITY_PAGE_KEYS } from '../../src/features/types/view-types';
import ar from '../../src/locales/ar.json' with { type: 'json' };
import en from '../../src/locales/en.json' with { type: 'json' };
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

async function settle(page: Page) {
  await expect(page.locator('.view-crossfade').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const dialogPanel = (dialog: Locator) => dialog.locator('.dialog-surface, .dialog-padding').first();

async function checkDialog(page: Page, name: string, output: string, surface: Locator) {
  console.log(`Checking dialog gutters: ${name}`);
  await expect(surface).toBeVisible();
  const insets = await surface.evaluate((panel) => {
    return Array.from(panel.querySelectorAll('.dialog-inset')).flatMap((node) => {
      const css = getComputedStyle(node);
      if (!node.getClientRects().length || css.visibility === 'hidden') return [];
      return [{ start: parseFloat(css.paddingInlineStart), end: parseFloat(css.paddingInlineEnd) }];
    });
  });
  if (insets.length) {
    for (const inset of insets) {
      expect(inset.end).toBe(16);
      expect(inset.start).toBeGreaterThanOrEqual(16);
    }
  } else if (name !== 'address-drawer') {
    expect(
      await surface.evaluate((node) => parseFloat(getComputedStyle(node).paddingInlineEnd))
    ).toBe(16);
  }
  await surface.screenshot({ path: path.join(output, `${name}.png`), animations: 'disabled' });
  if (name === 'address-drawer') {
    await page.locator('#button-close-dialog').click();
  } else {
    await page.keyboard.press('Escape');
  }
  await expect(surface, `${name} closes after dismissal`).toBeHidden();
}

// Each shell and language sets up its own browser, so they can run side by side.
test.describe.configure({ mode: 'parallel' });

for (const shell of [
  { file: 'popup.html', width: 360, height: 600 },
  { file: 'sidepanel.html', width: 420, height: 800 },
  { file: 'app.html', width: 1000, height: 800 },
]) {
  for (const lang of ['en', 'ar']) {
    test(`${shell.file}: compact page and dialog gutters ${lang}`, async ({
      extensionPage: page,
      extensionId,
    }) => {
      test.setTimeout(180_000);
      page.setDefaultTimeout(12_000);
      page.setDefaultNavigationTimeout(30_000);
      const output = path.resolve(
        'test-output/screenshots/compact-gutters',
        shell.file.replace('.html', ''),
        lang
      );
      const messages = lang === 'en' ? en : ar;
      await mkdir(output, { recursive: true });
      // This inventory measures the resting gutters. Transition behaviour is
      // exercised by the independent dialog and keyboard scenarios.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: shell.width, height: shell.height });
      await page.evaluate(async (locale) => {
        await chrome.storage.local.set({
          language: locale,
          locale,
          preferredLanguage: locale,
          dialogPresentationBottomSheet: false,
        });
      }, lang);
      const metrics = [];
      for (const view of ACTIVITY_PAGE_KEYS) {
        console.log(`Checking ${shell.file} ${lang}: ${view}`);
        await page.goto(extensionUrl(extensionId, `${shell.file}?view=${view}`), {
          waitUntil: 'domcontentloaded',
        });
        await settle(page);
        await page.waitForFunction((locale) => document.documentElement.lang === locale, lang);
        const owner = page.locator('.page-inset, .page-inset-wide').first();
        await expect(owner).toBeVisible();
        const padding = await owner.evaluate((node) => {
          const css = getComputedStyle(node);
          return {
            start: css.paddingInlineStart,
            end: css.paddingInlineEnd,
            top: css.paddingTop,
            bottom: css.paddingBottom,
          };
        });
        expect(padding.start).toBe('8px');
        expect(padding.end).toBe('8px');
        expect(padding.top).toBe('8px');
        metrics.push({ view, ...padding });
        await page.screenshot({ path: path.join(output, `${view}.png`), animations: 'disabled' });
      }

      // Reach shared dialogs and both presentations through actual mailbox controls.
      for (const sheet of [false, true]) {
        await page.evaluate(async (bottomSheet) => {
          await chrome.storage.local.set({ dialogPresentationBottomSheet: bottomSheet });
        }, sheet);
        await page.goto(extensionUrl(extensionId, `${shell.file}?view=mailbox`), {
          waitUntil: 'domcontentloaded',
        });
        await settle(page);
        await page
          .locator('.account-selector-container')
          .getByRole('button', { name: messages.inbox.showQrAria })
          .click();
        const qr = page.getByRole('dialog', { name: messages.activity.dialogQr, exact: true });
        await checkDialog(page, `qr-${sheet ? 'sheet' : 'dialog'}`, output, dialogPanel(qr));
        const tagButton = page
          .locator('.account-selector-container')
          .getByRole('button')
          .filter({ hasText: messages.common.addTag });
        await tagButton.click();
        const tags = page.getByRole('dialog', {
          name: messages.tagManagement.setTags,
          exact: true,
        });
        await checkDialog(page, `tags-${sheet ? 'sheet' : 'dialog'}`, output, dialogPanel(tags));
      }
      await page.keyboard.press('Control+k');
      const palette = page.getByRole('dialog', {
        name: messages.commandPalette.title,
        exact: true,
      });
      await expect(palette.getByRole('searchbox')).toBeFocused();
      await checkDialog(page, 'command-palette', output, dialogPanel(palette));
      await page.keyboard.press('?');
      const shortcuts = page.getByRole('dialog', {
        name: messages.keyboardShortcuts.title,
        exact: true,
      });
      await checkDialog(page, 'keyboard-shortcuts', output, dialogPanel(shortcuts));

      await page.evaluate(async () => {
        await chrome.storage.local.set({ dialogPresentationBottomSheet: false });
      });
      await page.goto(extensionUrl(extensionId, `${shell.file}?view=mailbox`), {
        waitUntil: 'domcontentloaded',
      });
      await settle(page);
      await page.locator('#button-open-dropdown').click();
      const drawer = page.locator('[data-account-selector-pane]');
      await expect(drawer).toBeVisible();
      expect(await drawer.evaluate((node) => getComputedStyle(node).paddingInlineEnd)).toBe('8px');
      expect(await drawer.evaluate((node) => getComputedStyle(node).paddingTop)).toBe('25px');
      await checkDialog(page, 'address-drawer', output, page.locator('#account-selector-dialog'));

      await page.goto(extensionUrl(extensionId, `${shell.file}?view=identities`), {
        waitUntil: 'domcontentloaded',
      });
      await settle(page);
      await page.getByRole('button', { name: messages.nav.fabCreateIdentity, exact: true }).click();
      await expect(page.locator('#create-identity-name')).toBeVisible();
      await checkDialog(
        page,
        'identity-editor',
        output,
        page.locator('.identity-overlay .dialog-surface')
      );

      await page.goto(extensionUrl(extensionId, `${shell.file}?view=settings`), {
        waitUntil: 'domcontentloaded',
      });
      await settle(page);
      await page
        .locator('#setting-vault-lock')
        .getByRole('button', { name: messages.preferences.vaultMasterPassword, exact: true })
        .click();
      await checkDialog(
        page,
        'master-password',
        output,
        dialogPanel(page.locator('[data-activity-dialog-key="dialog:masterPassword"]'))
      );
      await page
        .getByRole('button', { name: messages.preferences.exportDataAria, exact: true })
        .click();
      await checkDialog(
        page,
        'export-backup',
        output,
        dialogPanel(page.locator('[data-activity-dialog-key="dialog:export"]'))
      );
      await writeFile(path.join(output, 'metrics.json'), JSON.stringify(metrics, null, 2));
    });
  }
}
