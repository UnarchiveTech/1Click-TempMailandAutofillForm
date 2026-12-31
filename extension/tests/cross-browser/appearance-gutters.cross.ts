/** Ported from the Playwright spec compact-gutters (screenshots and metrics file not ported). */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { ACTIVITY_PAGE_KEYS } from '../../src/features/types/view-types';
import ar from '../../src/locales/ar.json' with { type: 'json' };
import en from '../../src/locales/en.json' with { type: 'json' };
import { goto, run, until } from './appearance-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(180_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

/** Measures the resting gutters of an open dialog, then dismisses it. */
async function checkDialog(
  page: TestExtensionPage,
  name: string,
  surface: PageTarget,
  css?: string
) {
  await page.expect(surface).toBeVisible();
  const measured = await run(
    page,
    (selector: string) => {
      const panel = selector
        ? document.querySelector(selector)
        : [...document.querySelectorAll('[role="dialog"], dialog')]
            .filter((e) => e.getClientRects().length)
            .slice(-1)[0]
            ?.querySelector('.dialog-surface, .dialog-padding');
      if (!panel) return null;
      const insets = [...panel.querySelectorAll('.dialog-inset')].flatMap((node) => {
        const style = getComputedStyle(node);
        if (!node.getClientRects().length || style.visibility === 'hidden') return [];
        return [
          { start: parseFloat(style.paddingInlineStart), end: parseFloat(style.paddingInlineEnd) },
        ];
      });
      return { insets, end: parseFloat(getComputedStyle(panel).paddingInlineEnd) };
    },
    css ?? ''
  );
  if (!measured) throw new Error(`${name}: no dialog panel`);
  if (measured.insets.length) {
    for (const inset of measured.insets) {
      expect({ name, end: inset.end }).toEqual({ name, end: 16 });
      expect(inset.start).toBeGreaterThanOrEqual(16);
    }
  } else if (name !== 'address-drawer') {
    expect({ name, end: measured.end }).toEqual({ name, end: 16 });
  }
  if (name === 'address-drawer') await page.click('#button-close-dialog');
  else await page.keyboard.press('Escape');
  await page.expect(surface).toBeHidden();
}

for (const shell of [
  { file: 'popup.html', width: 360, height: 600 },
  { file: 'sidepanel.html', width: 420, height: 800 },
  { file: 'app.html', width: 1000, height: 800 },
]) {
  for (const lang of ['en', 'ar']) {
    test(`${BROWSER}: ${shell.file} compact page and dialog gutters ${lang}`, async () => {
      const messages = lang === 'en' ? en : ar;
      const page = await open(ext, shell.file, {
        width: shell.width,
        height: shell.height,
        settings: {
          language: lang,
          locale: lang,
          preferredLanguage: lang,
          dialogPresentationBottomSheet: false,
        },
      });
      if (BROWSER === 'chrome') await page.setReducedMotion('reduce');
      const visit = async (view: string) => {
        await goto(page, `${shell.file}?view=${view}`);
        await page.waitFor({ css: '.view-crossfade', nth: 'first' }, { timeoutMs: 15_000 });
        await run(page, async () => void (await document.fonts.ready));
        await page.expect('html').toHaveAttribute('lang', lang);
      };
      for (const view of ACTIVITY_PAGE_KEYS) {
        await visit(view);
        await page.expect({ css: '.page-inset, .page-inset-wide', nth: 'first' }).toBeVisible();
        const padding = await run<string[]>(page, () => {
          const owner = [...document.querySelectorAll('.page-inset, .page-inset-wide')].find(
            (e) => e.getClientRects().length
          ) as Element;
          const style = getComputedStyle(owner);
          return [style.paddingInlineStart, style.paddingInlineEnd, style.paddingTop];
        });
        expect([view, ...padding]).toEqual([view, '8px', '8px', '8px']);
      }

      const dialog = (name: string) => ({ role: 'dialog', name, exact: true });
      const panel = (within: PageTarget) =>
        ({ css: '.dialog-surface, .dialog-padding', within, nth: 'first' }) as const;
      const activity = (key: string) => {
        const root = `[data-activity-dialog-key="dialog:${key}"]`;
        return [root, `${root} .dialog-surface, ${root} .dialog-padding`] as const;
      };
      // Shared dialogs and both presentations, through the mailbox controls. Real clicks,
      // because a dialog expects focus on what opened it.
      for (const sheet of [false, true]) {
        await ext.storage.set({ dialogPresentationBottomSheet: sheet });
        await visit('mailbox');
        const bar = '.account-selector-container';
        await page.click(
          { role: 'button', name: messages.inbox.showQrAria, within: bar },
          { real: true }
        );
        await checkDialog(page, 'qr', panel(dialog(messages.activity.dialogQr)));
        await page.click(
          { role: 'button', hasText: messages.common.addTag, within: bar },
          { real: true }
        );
        await checkDialog(page, 'tags', panel(dialog(messages.tagManagement.setTags)));
      }
      // A dialog gives focus back once it has left the page; do not open the palette before.
      await page.expect({ css: '[role="dialog"]', hidden: true }).toHaveCount(0);
      await page.keyboard.press('Control+k');
      const palette = dialog(messages.commandPalette.title);
      await page.expect({ css: 'input', within: palette }).toBeFocused();
      await checkDialog(page, 'command-palette', panel(palette));
      await page.keyboard.press('?');
      await checkDialog(
        page,
        'keyboard-shortcuts',
        panel(dialog(messages.keyboardShortcuts.title))
      );

      await ext.storage.set({ dialogPresentationBottomSheet: false });
      await visit('mailbox');
      await page.click('#button-open-dropdown', { real: true });
      await page.expect('[data-account-selector-pane]').toBeVisible();
      expect(
        await run<string[]>(page, () => {
          const style = getComputedStyle(
            document.querySelector('[data-account-selector-pane]') as Element
          );
          return [style.paddingInlineEnd, style.paddingTop];
        })
      ).toEqual(['8px', '25px']);
      await checkDialog(
        page,
        'address-drawer',
        '#account-selector-dialog',
        '#account-selector-dialog'
      );

      await visit('identities');
      await page.click(
        { role: 'button', name: messages.nav.fabCreateIdentity, exact: true },
        { real: true }
      );
      await page.expect('#create-identity-name').toBeVisible();
      const editor = '.identity-overlay .dialog-surface';
      // Escape reaches the editor once it has taken focus.
      await until(
        () => page.evaluate<boolean>(`!!document.activeElement?.closest('.identity-overlay')`),
        (inside) => inside
      );
      await checkDialog(page, 'identity-editor', editor, editor);

      await visit('settings');
      await page.click(
        {
          role: 'button',
          name: messages.preferences.vaultMasterPassword,
          exact: true,
          within: '#setting-vault-lock',
        },
        { real: true }
      );
      const [masterRoot, masterPanel] = activity('masterPassword');
      await checkDialog(page, 'master-password', panel(masterRoot), masterPanel);
      await page.click(
        { role: 'button', name: messages.preferences.exportDataAria, exact: true },
        { real: true }
      );
      const [exportRoot, exportPanel] = activity('export');
      await checkDialog(page, 'export-backup', panel(exportRoot), exportPanel);
      await page.close();
    });
  }
}
