/** Ported from attachment-library (screenshots left out). */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { focus, match, open, still, T, tap, test_ } from './g6-kit';
import { launch } from './launch';

setDefaultTimeout(90_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const RECEIPT = 'https://api.guerrillamail.com/__e2e__/receipt';
const LIBRARY = '[data-attachment-library]';
const ROWS = { css: `${LIBRARY} [data-attachment-entry]` };
const inLibrary = (role: string, name?: string) => ({ role, name, exact: true, within: LIBRARY });
const option = (name: string) => ({ role: 'option', name, exact: true });
const enter = async (page: TestExtensionPage, selector: string) => {
  await focus(page, selector);
  await page.keyboard.press('Enter');
};
const scrollTop = (page: TestExtensionPage) =>
  page.evaluate<number>(
    `document.querySelector('${LIBRARY}').closest('.scroll-body')?.scrollTop ?? 0`
  );

for (const shell of ['popup', 'sidepanel', 'app']) {
  test(
    test_(`${shell}: the attachment library searches, filters and previews sources`),
    async () => {
      const now = Date.now();
      const message = (id: string, subject: string, filename: string, from: string) => ({
        id,
        received_at: now,
        subject,
        from,
        body_plain: `Source: ${subject}`,
        attachments: [
          {
            filename,
            mimeType: filename.endsWith('.pdf') ? 'application/pdf' : 'image/png',
            downloadUrl: RECEIPT,
          },
        ],
      });
      const page = await open(ext, `${shell}.html?view=mailbox`, {
        width: shell === 'app' ? 1440 : 360,
        height: shell === 'app' ? 900 : 640,
        settings: {
          emailStorageAddressIndex: {
            'demo-inbox-1': 'demo.user@example.com',
            'library-inbox': 'receipts@example.com',
          },
          'storedEmailsByAddress_demo-inbox-1': [
            message('same-id', 'Shop receipt', 'shop-receipt.pdf', 'billing@shop.example'),
            {
              ...message('deleted', 'Deleted receipt', 'deleted.pdf', 'removed@example.com'),
              local_deleted: true,
            },
          ],
          'storedEmailsByAddress_library-inbox': [
            message('same-id', 'Travel ticket', 'ticket.png', 'travel@example.com'),
          ],
          'archivedEmailsByAddress_library-inbox': [
            message('archived', 'Archived invoice', 'invoice.pdf', 'archive@example.com'),
          ],
        },
      });
      const opener = '[aria-label="Attachment library"]';
      await enter(page, opener);
      await page.expect(ROWS, T).toHaveCount(3);
      await page.expect(LIBRARY).not.toContainText('deleted.pdf');
      await page.expect(LIBRARY).toContainText('Archived');
      const search = inLibrary('textbox', 'Search filenames, senders, subjects or inboxes');
      await page.fill(search, 'BILLING');
      await page.expect(ROWS).toHaveCount(1);
      await page.expect(ROWS).toContainText('shop-receipt.pdf');
      await tap(page, `${LIBRARY} [data-filter-chip="query"]`);
      await page.expect(search).toHaveValue('');
      await page.expect(search).toBeFocused();
      await page.expect(ROWS).toHaveCount(3);
      await page.fill(search, 'no-such-attachment');
      await page.expect(LIBRARY).toContainText('No matching attachments');
      await tap(page, { ...inLibrary('button', 'Clear filters'), nth: 'last' } as never);
      await page.expect(ROWS).toHaveCount(3);
      const type = inLibrary('combobox', 'File type');
      await tap(page, type);
      await tap(page, option('PDF'));
      await page.expect(ROWS).toHaveCount(2);
      await page.expect(type).toBeFocused();
      const inbox = inLibrary('combobox', 'Inbox');
      await tap(page, inbox);
      await tap(page, option('receipts@example.com'));
      await page.expect(ROWS).toHaveCount(1);
      await page.expect(ROWS).toContainText('invoice.pdf');
      await page.expect({ css: `${LIBRARY} [data-filter-chip]` }).toHaveCount(2);
      await still(page);
      const view = { ...inLibrary('button', 'View message'), within: ROWS };
      const viewCss = `${LIBRARY} [data-attachment-entry] button`;
      const focusView = () =>
        page.evaluate(
          `[...document.querySelectorAll('${viewCss}')].find((b) => b.textContent.includes('View message')).focus()`
        );
      await focusView();
      await page.keyboard.press('Enter');
      await page.expect('[data-attachment-source]', T).toContainText('Source: Archived invoice');
      await page.expect({ role: 'dialog' }).toHaveCount(1);
      await page.keyboard.press('Escape');
      await page.expect({ css: '[data-attachment-source]' }).toHaveCount(0);
      await page.expect(LIBRARY).toBeVisible();
      await page.expect(view).toBeFocused();
      await page.expect(type).toContainText('PDF');
      await page.expect(inbox).toContainText('receipts@example.com');
      await tap(page, view);
      await tap(page, { role: 'button', name: 'Back to results', exact: true });
      await page.expect(view, T).toBeFocused();

      const route = await ext.route(RECEIPT, {
        body: 'Test attachment',
        contentType: 'text/plain',
      });
      const opened = await ext.waitForPage(
        () => tap(page, { role: 'button', name: 'Download', exact: true, within: ROWS }),
        { url: /__e2e__\/receipt/, timeoutMs: 15_000 }
      );
      await match(() => opened.currentUrl(), RECEIPT);
      await opened.close();
      route.unroute();

      // A live bag removal must retire its attachments without reopening the dialog.
      await ext.storage.remove(['archivedEmailsByAddress_library-inbox']);
      await page.expect(ROWS, T).toHaveCount(0);
      await page.expect(LIBRARY).toContainText('No matching attachments');
      await page.keyboard.press('Escape');
      await page.expect({ css: LIBRARY }, T).toHaveCount(0);
      await page.expect(opener).toBeFocused();
      await page.close();
    }
  );
}

test(test_('library pagination, missing metadata and unsafe download URLs'), async () => {
  const now = Date.now();
  const page = await open(ext, 'popup.html', {
    settings: {
      'storedEmailsByAddress_demo-inbox-1': [
        ...Array.from({ length: 45 }, (_, i) => ({
          id: `attachment-${i}`,
          received_at: now - i,
          subject: `Invoice ${i}`,
          from: 'billing@shop.example',
          attachments: [
            {
              filename: `invoice-${i}.pdf`,
              mimeType: 'application/pdf',
              downloadUrl: 'javascript:alert(1)',
            },
          ],
        })),
        {
          id: 'flag-only',
          received_at: now - 1000,
          hasAttachment: true,
          subject: 'Missing manifest',
        },
      ],
    },
  });
  await tap(page, { role: 'button', name: 'Attachment library', exact: true });
  await page.expect(ROWS, T).toHaveCount(40);
  await still(page);
  await tap(page, { role: 'button', name: 'Show more attachments', within: LIBRARY });
  await page.expect(ROWS, T).toHaveCount(46);
  await page.expect(inLibrary('button', 'Download')).toHaveCount(0);
  const last = {
    ...inLibrary('button', 'View message'),
    within: { ...ROWS, nth: 'last' as const },
  };
  await page.evaluate(
    `[...[...document.querySelectorAll('${LIBRARY} [data-attachment-entry]')].at(-1).querySelectorAll('button')].find((b) => b.textContent.includes('View message')).focus()`
  );
  const before = await scrollTop(page);
  expect(before).toBeGreaterThan(0);
  await page.keyboard.press('Enter');
  await page.expect({ role: 'dialog' }, T).toHaveCount(1);
  await tap(page, { role: 'button', name: 'Back to results', exact: true });
  await page.expect(last, T).toBeFocused();
  // Restoring focus may scroll a little to reveal the control.
  await match(
    () =>
      page.evaluate(
        `(() => { const v = document.querySelector('${LIBRARY}').closest('.scroll-body'); return Math.abs(v.scrollTop - Math.min(${before}, v.scrollHeight - v.clientHeight)) <= 24; })()`
      ),
    true
  );
  await page.fill({ role: 'textbox', within: LIBRARY }, 'Missing manifest');
  await page.expect(ROWS).toHaveCount(1);
  await page.expect(ROWS).toContainText('Attachment name unavailable');
  await page.expect(ROWS).toContainText('provider has not supplied');
  await page.close();
});

for (const look of [
  {
    theme: 'dark',
    language: 'en',
    shell: 'sidepanel',
    title: 'Attachment library',
    fileType: 'File type',
    allTypes: 'All file types',
  },
  {
    theme: 'light',
    language: 'ar',
    shell: 'popup',
    title: 'مكتبة المرفقات',
    fileType: 'نوع الملف',
    allTypes: 'جميع أنواع الملفات',
  },
]) {
  test(
    test_(`library ${look.theme}/${look.language}: filters stay inside the dialog`),
    async () => {
      const page = await open(ext, `${look.shell}.html?view=mailbox`, {
        height: 640,
        settings: {
          themeMode: look.theme,
          locale: look.language,
          preferredLanguage: look.language,
          'storedEmailsByAddress_demo-inbox-1': [
            {
              id: 'receipt',
              received_at: Date.now(),
              from: 'billing@shop.example',
              subject: 'Receipt',
              attachments: [{ filename: 'receipt.pdf', mimeType: 'application/pdf' }],
            },
          ],
        },
      });
      await tap(page, { role: 'button', name: look.title, exact: true });
      await page.expect({ css: `${LIBRARY} [data-attachment-entry]` }, T).toHaveCount(1);
      const [width, scrollWidth, direction] = await page.evaluate<[number, number, string]>(
        `(() => { const n = document.querySelector('${LIBRARY}'); return [n.clientWidth, n.scrollWidth, getComputedStyle(n).direction]; })()`
      );
      expect(scrollWidth).toBeLessThanOrEqual(width + 1);
      expect(direction).toBe(look.language === 'ar' ? 'rtl' : 'ltr');
      await still(page);
      const fileType = inLibrary('combobox', look.fileType);
      await tap(page, fileType);
      await page.expect(option(look.allTypes), T).toBeVisible();
      await tap(page, option('PDF'));
      await page.expect(fileType).toBeFocused();
      await page.close();
    }
  );
}
