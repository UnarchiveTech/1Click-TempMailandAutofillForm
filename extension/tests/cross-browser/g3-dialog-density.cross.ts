/** Ported from the Playwright spec dialog-density. Screenshots and JSON evidence are not ported. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { demoSeedStorage } from '../e2e/seed';
import { click, type PageTarget, retry, run, start, WAIT } from './g3-kit';
import { BROWSER, open } from './launch';

setDefaultTimeout(600_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await start();
});
afterAll(async () => {
  await ext?.close();
});

const button = (name: string | RegExp, within?: PageTarget): PageTarget => ({
  role: 'button',
  name,
  exact: true,
  within,
});

/** Checks the open dialog's type scale and fit, then closes it. */
async function capture(
  page: TestExtensionPage,
  name: string,
  selector = '[data-dialog-density]',
  manager?: PageTarget
) {
  const step = manager ? { css: 'h3.dialog-heading', within: manager } : undefined;
  if (step) await page.expect(step, WAIT).toBeVisible();
  const surface: PageTarget = { css: selector, within: manager, nth: 'last' };
  await page.expect(surface, WAIT).toBeVisible();
  // Mark the exact surface: another dialog may remain underneath it while this one exits.
  await run(
    page,
    ([css, inManager]: [string, boolean]) => {
      const scope = inManager
        ? [...document.querySelectorAll('[role="dialog"]')].find((d) =>
            d.querySelector('h3.dialog-heading')
          )
        : document;
      const all = [...(scope ?? document).querySelectorAll(css)].filter((e) => e.checkVisibility());
      (window as unknown as { surface: Element }).surface = all[all.length - 1];
    },
    [selector, !!manager] as [string, boolean]
  );
  await retry(async () => {
    const m = await run(page, async () => {
      await document.fonts.ready;
      const node = (window as unknown as { surface: HTMLElement }).surface;
      const heading =
        node.querySelector('h3.dialog-heading') ?? node.querySelector('.dialog-heading');
      const description = node.querySelector('.dialog-description');
      const header = node.querySelector('.dialog-header');
      return {
        density: node.dataset.dialogDensity,
        width: node.clientWidth,
        height: node.getBoundingClientRect().height,
        available: window.visualViewport?.height ?? window.innerHeight,
        titleSize: heading && getComputedStyle(heading).fontSize,
        titleLine: heading && getComputedStyle(heading).lineHeight,
        descriptionSize: description && getComputedStyle(description).fontSize,
        headerGap: header && getComputedStyle(header).rowGap,
        overflow: node.scrollWidth > node.clientWidth + 1,
      };
    });
    const roomy = m.width >= 480 && m.available >= 720;
    const got = { name, ...m };
    if (selector.includes('[data-dialog-density]')) {
      expect(got).toMatchObject({ density: roomy ? 'roomy' : 'compact' });
    }
    if (m.titleSize) {
      expect(got).toMatchObject({
        titleSize: roomy ? '22px' : '16px',
        titleLine: roomy ? '28px' : '24px',
      });
    }
    if (m.descriptionSize) expect(got).toMatchObject({ descriptionSize: '14px' });
    if (m.headerGap) expect(got).toMatchObject({ headerGap: roomy ? '12px' : '8px' });
    expect(got).toMatchObject({ overflow: false });
    expect(m.height).toBeLessThanOrEqual(m.available);
  });
  if (selector === '#account-selector-dialog') await click(page, '#button-close-dialog');
  else {
    if (selector === '.color-picker-panel') {
      await run(page, () => {
        const node = (window as unknown as { surface: HTMLElement }).surface;
        (node.querySelector<HTMLElement>('input, button') ?? node).focus();
      });
    }
    // Escape pressed before a dialog has taken focus is lost.
    await retry(
      async () =>
        expect(
          await run(page, () => !!document.activeElement?.closest('[role="dialog"], [role="menu"]'))
        ).toBe(true),
      2000
    ).catch(() => {});
    await page.keyboard.press('Escape');
  }
  if (step) {
    await page.expect(step, WAIT).toHaveCount(0);
    await page.expect(surface).toBeVisible();
  } else {
    await retry(async () =>
      expect({
        name,
        open: await run(page, () => {
          const node = (window as unknown as { surface: HTMLElement }).surface;
          return node.isConnected && node.checkVisibility({ checkVisibilityCSS: true });
        }),
      }).toEqual({ name, open: false })
    );
  }
}

const seed = () => {
  const now = Date.now();
  const { addresses } = demoSeedStorage(true) as { addresses: object[] };
  return {
    uiDensity: 'expanded',
    locale: 'en',
    language: 'en',
    preferredLanguage: 'en',
    dialogPresentationBottomSheet: false,
    addresses: addresses.map((a) => ({ ...a, tags: [{ name: 'Work', color: '#6750a4' }] })),
    identities: [
      {
        id: 'profile',
        name: 'Personal',
        firstNames: 'Alex',
        lastNames: 'River',
        createdAt: now,
        isDefault: true,
        useRandomPassword: true,
      },
    ],
    selectedIdentityId: 'profile',
    activityEvents: [
      {
        id: 'profile-review',
        type: 'email_received',
        timestamp: now,
        data: { address: 'demo.user@example.com', subject: 'Receipt' },
      },
    ],
    emailLabels: { 'demo.user@example.com_demo-seed-1': ['Receipts'] },
    emailLabelCatalog: [{ name: 'Receipts', color: '#6750a4' }],
    savedSearchFilters: [
      {
        id: 'filter',
        name: 'Work messages',
        searchQuery: 'verification',
        hasOTP: false,
        createdAt: now,
      },
    ],
    loginInfo: [
      {
        id: 'login',
        domain: 'shop.example',
        email: 'demo.user@example.com',
        password: '',
        timestamp: now,
      },
    ],
    'storedEmailsByAddress_demo-inbox-1': [
      {
        id: 'demo-seed-1',
        from: 'billing@shop.example',
        from_name: 'Shop',
        subject: 'Receipt',
        received_at: now,
        original_inbox: 'demo.user@example.com',
        body_plain: 'https://shop.example/receipt https://instagram.com/shop',
        attachments: [
          {
            filename: 'receipt.pdf',
            mimeType: 'application/pdf',
            downloadUrl: 'https://shop.example/receipt.pdf',
          },
        ],
      },
    ],
  };
};

for (const shell of [
  { file: 'popup', width: 360, height: 600 },
  { file: 'sidepanel', width: 420, height: 820 },
  { file: 'app', width: 1440, height: 900 },
]) {
  const openShell = async () => {
    const page = await open(ext, 'popup.html', {
      width: shell.width,
      height: shell.height,
      legacyDemo: true,
      settings: seed(),
    });
    const go = async (view: string) => {
      await page.goto(`${shell.file}.html?view=${view}`);
      await retry(async () =>
        expect(
          await page.evaluate<boolean>("new URL(location.href).searchParams.has('view')")
        ).toBe(false)
      );
      await page.expect({ css: '.view-crossfade', nth: 'first' }, WAIT).toBeVisible();
    };
    return { page, go };
  };

  test(`${BROWSER}: ${shell.file}: dialog profiles, custom shells and nested content`, async () => {
    const { page, go } = await openShell();

    await go('mailbox');
    await click(page, '#button-qr-code');
    await capture(page, 'qr');
    await click(page, '#button-open-dropdown');
    await capture(page, 'address-drawer', '#account-selector-dialog');
    await click(page, '#button-open-dropdown');
    await click(page, '#button-create-new-mail');
    await capture(
      page,
      'create-address',
      '[data-activity-dialog-key="dialog:createAddress"] [data-dialog-density]'
    );
    await go('mailbox');
    await click(page, { ...(button('Edit tag Work') as object), nth: 'first' });
    await click(page, button(en.tagManagement.customColor));
    await capture(page, 'custom-color', '.color-picker-panel');
    await capture(page, 'set-tags');
    await click(page, '#button-delete');
    await capture(page, 'delete-confirm');
    await click(page, button(en.attachmentLibrary.title));
    await capture(page, 'attachment-library');
    await page.keyboard.press('?');
    await page
      .expect({ role: 'dialog', name: en.keyboardShortcuts.title, exact: true }, WAIT)
      .toBeVisible();
    await capture(page, 'shortcuts');
    await page.keyboard.press('Control+k');
    await page
      .expect(
        {
          css: 'input',
          within: { role: 'dialog', name: en.commandPalette.title, exact: true },
          nth: 'first',
        },
        WAIT
      )
      .toBeFocused();
    await capture(
      page,
      'command-palette',
      '[data-activity-dialog-key="dialog:commandPalette"] .dialog-surface'
    );
    await click(page, '[data-mailbox-open-search]');
    await page.expect('#inbox-search-input', WAIT).toBeFocused();
    await click(page, '#button-saved-filters');
    await click(page, '#button-manage-filters');
    await capture(page, 'manage-filters');
    await page.fill('#inbox-search-input', 'receipt');
    await click(page, '#button-save-as-filter');
    await capture(page, 'save-filter');
    await go('mailbox');
    await click(page, '[data-selectable-row="demo-seed-1"] [data-row-primary]');
    await click(page, {
      ...(button(en.inbox.linksInEmail.replace('{n}', '2')) as object),
      nth: 'first',
    });
    await capture(page, 'message-links');
    await click(page, button(en.inbox.emailActions.addLabel));
    await capture(page, 'message-labels');
    await click(page, '#button-download');
    await capture(page, 'message-download');
    await go('addresses');
    await click(page, '[data-selectable-row="demo-inbox-1"] [data-row-primary]');
    await click(page, button(en.addressView.downloadEmails));
    await capture(page, 'export-wizard');

    await go('settings');
    await click(page, button(en.preferences.vaultMasterPassword, '#setting-vault-lock'));
    await capture(page, 'master-password');
    await click(page, button(en.preferences.exportDataAria));
    await capture(page, 'export-backup');
    await click(page, button(en.preferences.importDataAria));
    await capture(page, 'import-backup');
    await click(page, { role: 'switch', name: en.webdav.enabledAria, exact: true });
    await capture(page, 'webdav');
    await go('mailProvider');
    await click(page, button(en.mailProvider.editJsonOpen));
    await capture(page, 'provider-json');

    await go('identities');
    await click(page, button(en.nav.fabCreateIdentity));
    await page.expect('#create-identity-name', WAIT).toBeVisible();
    await capture(page, 'identity-create');
    await go('identities');
    await click(page, button(en.identities.edit));
    await capture(page, 'identity-edit');
    await go('loginInfo');
    await click(page, '[data-selectable-row="login"] [data-row-primary]');
    await click(page, button(en.relatedMessages.title));
    await capture(page, 'related-messages');

    const openManager = async (view: 'organize' | 'automation') => {
      if (shell.file !== 'app') {
        await go(view);
        return undefined;
      }
      await go('mailbox');
      await click(page, `[data-sidebar-destination="${view}"]`);
      const manager: PageTarget = { role: 'dialog', name: en.nav[view], exact: true };
      await page.expect(manager, WAIT).toBeVisible();
      return manager;
    };
    const organize = await openManager('organize');
    const inOrganize = (name: string | RegExp) => button(name, organize);
    const tab = (name: RegExp) => ({ role: 'tab', name, within: organize });
    const captureOrganize = (name: string) =>
      capture(page, name, '[data-dialog-density]', organize);
    await click(page, tab(/^Tags/));
    await click(page, inOrganize(en.nav.fabCreateTag));
    await captureOrganize('tag-create');
    await click(page, {
      css: '[title="Edit tag Work"]',
      within: organize,
    });
    await captureOrganize('tag-edit');
    await click(page, inOrganize(en.organize.openTagUsage.replace('{name}', 'Work')));
    await captureOrganize('tag-usage');
    await click(page, tab(/^Labels/));
    await click(page, inOrganize(en.nav.fabCreateLabel));
    await captureOrganize('label-create');
    await click(page, { ...(inOrganize(en.labelManagement.rename) as object), nth: 'first' });
    await captureOrganize('label-rename');
    await click(page, inOrganize(en.organize.openLabelUsage.replace('{name}', 'Receipts')));
    await captureOrganize('label-usage');
    await click(page, tab(/^Filters/));
    await click(
      page,
      inOrganize(en.filtersManagement.editFilter.replace('{name}', 'Work messages'))
    );
    await captureOrganize('filter-edit');
    await click(
      page,
      inOrganize(en.filtersManagement.renameFilter.replace('{name}', 'Work messages'))
    );
    await captureOrganize('filter-rename');

    const automation = await openManager('automation');
    await click(page, button(en.automation.ruleAdd, automation));
    await capture(page, 'mailbox-rule', '[data-dialog-density]', automation);
    await click(page, {
      role: 'tab',
      name: new RegExp(`^${en.intelligence.rulesTitle}`),
      within: automation,
    });
    await click(page, button(en.intelligence.ruleAdd, automation));
    await capture(page, 'site-rule', '[data-dialog-density]', automation);

    await page.close();
  });

  // Separate from the walk above: after it, the Activity list came up empty in this suite.
  test(`${BROWSER}: ${shell.file}: activity, about, tour and bottom-sheet dialogs`, async () => {
    const { page, go } = await openShell();
    await go('analytics');
    await click(page, button(en.activityExplorer.dashboard));
    await capture(page, 'dashboard');
    await click(page, { ...(button(en.activityExplorer.details) as object), nth: 'first' });
    await capture(page, 'activity-event');
    await go('about');
    await click(page, button(en.about.sourceCode));
    await capture(page, 'source-code');
    await click(page, button(en.productTour.replay));
    await capture(
      page,
      'product-tour',
      '[aria-labelledby="product-tour-title"] [data-dialog-density]'
    );

    await ext.storage.set({ dialogPresentationBottomSheet: true });
    await go('mailbox');
    await click(page, '#button-qr-code');
    await capture(page, 'qr-sheet');
    await click(page, { ...(button('Edit tag Work') as object), nth: 'first' });
    await capture(page, 'tags-sheet');
    await page.close();
  });
}

test(`${BROWSER}: wide dialog changes density with its width or available height`, async () => {
  const page = await open(ext, 'app.html?view=mailbox', {
    width: 1440,
    height: 900,
    legacyDemo: true,
  });
  await click(page, button(en.attachmentLibrary.title));
  const surface: PageTarget = { css: '[data-dialog-density]', nth: 'last' };
  const density = (value: string) =>
    page.expect(surface, WAIT).toHaveAttribute('data-dialog-density', value);
  await density('roomy');
  await page.setViewportSize(420, 820);
  await density('compact');
  await page.setViewportSize(900, 650);
  await density('compact');
  await page.setViewportSize(900, 900);
  await density('roomy');
  await capture(page, 'resized-library');
  await page.close();
});
