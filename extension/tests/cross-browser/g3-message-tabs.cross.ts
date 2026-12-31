/** Ported from the Playwright spec message-tabs. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import ar from '../../src/locales/ar.json' with { type: 'json' };
import en from '../../src/locales/en.json' with { type: 'json' };
import { demoSeedStorage } from '../e2e/seed';
import { click, type PageTarget, press, retry, run, start, WAIT } from './g3-kit';
import { BROWSER, open } from './launch';

setDefaultTimeout(150_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await start();
});
afterAll(async () => {
  await ext?.close();
});

const KEY = 'storedEmailsByAddress_demo-inbox-1';
const APP = { width: 1440, height: 900 };
const TABS = { css: '[data-message-tabs] [role="tab"]' };
const tab = (subject: string): PageTarget => ({ ...TABS, hasText: subject });
const inList = (subject: string) => ({ text: subject, exact: true, within: '[data-mainview]' });
/** Opens a row and waits for its tab: the split pane moves the list as it opens. */
async function openInTab(page: TestExtensionPage, subject: string) {
  // Not a real click: the list moves as it scrolls a row into view, which sends a pointer to the next one.
  await page.click(inList(subject), WAIT);
  await page.expect(tab(subject), WAIT).toHaveAttribute('aria-selected', 'true');
}
const scrollTop = (page: TestExtensionPage) =>
  run(page, () => document.querySelector('[data-message-scroll]')?.scrollTop ?? -1);
const scrolled = (page: TestExtensionPage) =>
  retry(async () => expect(await scrollTop(page)).toBeGreaterThan(300));

test(`${BROWSER}: popup bootstrap has no runtime errors`, async () => {
  await ext.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { errorsSeen: string[] }).errorsSeen = seen;
    addEventListener('error', (e) => seen.push(String((e as ErrorEvent).message)));
    addEventListener('unhandledrejection', (e) =>
      seen.push(String((e as PromiseRejectionEvent).reason))
    );
  });
  try {
    const page = await open(ext, 'popup.html');
    await page.expect('#email-button-demo-seed-1 [data-row-primary]', WAIT).toBeVisible();
    expect(await page.evaluate<string[]>('window.errorsSeen')).toEqual([]);
    await page.close();
  } finally {
    await ext.clearInitScripts();
  }
});

test(`${BROWSER}: a background and foreground refresh keeps the open reader and tabs`, async () => {
  const page = await open(ext, 'app.html?view=mailbox', {
    width: 1100,
    height: 780,
    legacyDemo: true,
    settings: {
      [KEY]: ['First receipt', 'Second alert'].map((subject, i) => ({
        id: `visibility-${i}`,
        subject,
        from: 'sender@example.com',
        received_at: Date.now() - i * 10_000,
        original_inbox: 'demo.user@example.com',
        body_plain: `Body for ${subject}`,
      })),
    },
  });
  await openInTab(page, 'First receipt');
  await openInTab(page, 'Second alert');
  await run(page, () => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
      document.dispatchEvent(new Event('visibilitychange'));
    }
    Reflect.deleteProperty(document, 'visibilityState');
  });
  await page.expect(TABS, WAIT).toHaveCount(2);
  await page.expect(tab('Second alert')).toHaveAttribute('aria-selected', 'true');
  await page.expect('[data-message-scroll]').toBeVisible();
  await click(page, tab('First receipt'));
  await page.expect(tab('First receipt')).toHaveAttribute('aria-selected', 'true');
  await page.close();
});

const subjects = [
  'First receipt',
  'Second alert',
  'Third invoice',
  'Fourth update',
  'Fifth document',
  'Sixth message',
];

for (const width of [1000, 1440]) {
  for (const lang of ['en', 'ar']) {
    test(`${BROWSER}: message tabs: ${width}px ${lang}`, async () => {
      const messages = lang === 'en' ? en : ar;
      const now = Date.now();
      const page = await open(ext, 'app.html?view=mailbox', {
        width,
        height: 900,
        legacyDemo: true,
        settings: {
          language: lang,
          locale: lang,
          preferredLanguage: lang,
          readEmails: {},
          [KEY]: subjects.map((subject, index) => ({
            id: `tab-mail-${index}`,
            subject,
            from: `sender${index}@example.com`,
            from_name: `Sender ${index}`,
            received_at: now - index * 10_000,
            original_inbox: 'demo.user@example.com',
            body_html: Array.from(
              { length: 100 },
              (_, line) => `<p>${subject} paragraph ${line}</p>`
            ).join(''),
            body_plain: `${subject} content`,
          })),
        },
      });
      await retry(async () =>
        expect(await page.evaluate<string>('document.documentElement.lang')).toBe(lang)
      );
      const show = (subject: string) => openInTab(page, subject);
      const selected = (subject: string) =>
        page.expect(tab(subject), WAIT).toHaveAttribute('aria-selected', 'true');
      const count = (n: number) => page.expect(TABS, WAIT).toHaveCount(n);
      const combobox = {
        role: 'combobox',
        name: messages.inbox.messageTabsLabel,
        within: '[data-message-tabs]',
      };

      await show(subjects[0]);
      await count(1);
      await page.expect(combobox).toBeHidden();
      await page.expect('[data-message-scroll]', WAIT).toBeVisible();
      await retry(async () =>
        expect(
          await run(page, () => {
            const node = document.querySelector('[data-message-scroll]') as HTMLElement;
            const bounds = node.getBoundingClientRect();
            const header =
              node.parentElement?.parentElement?.querySelector('[data-message-header]');
            const toolbar = node.parentElement?.querySelector('[data-action-tier="XS"]');
            return {
              overflow: getComputedStyle(node).overflowY,
              gapBelowHeader: Math.round(
                bounds.top - (header?.getBoundingClientRect().bottom ?? 0)
              ),
              gapAboveToolbar: Math.round(
                (toolbar?.getBoundingClientRect().top ?? 0) - bounds.bottom
              ),
            };
          })
        ).toEqual({ overflow: 'auto', gapBelowHeader: 12, gapAboveToolbar: 8 })
      );
      await retry(async () =>
        expect(
          await run(page, () => {
            const n = document.querySelector('[data-message-scroll]') as HTMLElement;
            return n.scrollHeight - n.clientHeight;
          })
        ).toBeGreaterThan(350)
      );
      await run(page, () => {
        (document.querySelector('[data-message-scroll]') as HTMLElement).scrollTop = 350;
      });
      await scrolled(page);
      await show(subjects[1]);
      await count(2);
      await click(page, tab(subjects[0]));
      await scrolled(page);
      await show(subjects[0]);
      await count(2);
      const focusTab = async (subject: string) => {
        await run(
          page,
          (text: string) =>
            [...document.querySelectorAll<HTMLElement>('[data-message-tabs] [role="tab"]')]
              .find((t) => t.textContent?.includes(text))
              ?.focus(),
          subject
        );
        await page.expect(tab(subject)).toBeFocused();
      };
      await focusTab(subjects[0]);
      await page.keyboard.press(lang === 'ar' ? 'ArrowLeft' : 'ArrowRight');
      await selected(subjects[1]);
      await page.expect(tab(subjects[1])).toBeFocused();
      await page.keyboard.press('Delete');
      await count(1);
      await selected(subjects[0]);

      // Collapse destroys the reader DOM while retaining the session tab state.
      await click(page, {
        role: 'button',
        name: messages.common.collapseDetailPane,
        exact: true,
      });
      await page.expect({ css: '[data-message-tabs]' }, WAIT).toHaveCount(0);
      await click(page, { role: 'button', name: messages.common.expandSplitPane, exact: true });
      await count(1);
      await scrolled(page);

      if (width === 1000) {
        await click(page, {
          role: 'button',
          name: messages.inbox.emailActions.selectAll,
          exact: true,
          within: '[data-mainview]',
          nth: 'first',
        });
        await page.expect({ css: '[data-message-tabs]' }, WAIT).toHaveCount(0);
        await page
          .expect({ role: 'button', name: messages.common.expandDetailPane, exact: true }, WAIT)
          .toBeVisible();
        await click(page, {
          role: 'button',
          name: messages.inbox.emailActions.deselectAll,
          exact: true,
          within: '[data-selection-strip]',
        });
        await count(1);
        await scrolled(page);
      }

      for (const subject of subjects.slice(1)) {
        await show(subject);
        await selected(subject);
      }
      await count(6);
      expect(
        await run(page, () => {
          const n = document.querySelector('[data-message-tabs] [role="tablist"]') as HTMLElement;
          return n.scrollWidth > n.clientWidth;
        })
      ).toBe(true);
      await click(page, combobox);
      await page.expect({ role: 'listbox' }, WAIT).toBeVisible();
      await click(page, { role: 'option', hasText: subjects[0] });
      await selected(subjects[0]);

      // The reader's archive action closes only its tab and opens a neighbour.
      await click(page, {
        role: 'button',
        name: messages.common.archive,
        exact: true,
        within: '[data-message-tab-panel]',
      });
      await count(5);
      await page.expect(tab(subjects[0])).toHaveCount(0);
      for (const subject of subjects.slice(1)) {
        const label = messages.inbox.closeMessageTab.replace('{subject}', subject);
        await press(page, `[data-message-tabs] [aria-label="${label}"]`, 'Enter');
        await page.expect(tab(subject), WAIT).toHaveCount(0);
      }
      await page.expect({ css: '[data-message-tabs]' }).toHaveCount(0);
      await page.expect('[data-message-tab-panel]', WAIT).toBeFocused();
      await page.close();
    });
  }
}

test(`${BROWSER}: compact popup keeps the single-message route`, async () => {
  const page = await open(ext, 'popup.html');
  await click(page, { text: 'Your verification code', exact: true });
  await page.expect('[data-message-scroll]', WAIT).toBeVisible();
  await page.expect({ css: '[data-message-tabs]' }).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: tabs isolate identical IDs across inboxes and react to removal`, async () => {
  const [first] = (demoSeedStorage() as { addresses: { id: string; address: string }[] }).addresses;
  const second = { ...first, id: 'demo-inbox-2', address: 'second@example.com' };
  const message = {
    id: '42',
    from: 'sender@example.com',
    received_at: Date.now(),
    body_plain: 'Scoped message content',
  };
  const page = await open(ext, 'app.html?view=mailbox', {
    ...APP,
    settings: {
      addresses: [first, second],
      emailStorageAddressIndex: { [first.id]: first.address, [second.id]: second.address },
      [`storedEmailsByAddress_${first.id}`]: [
        { ...message, subject: 'First inbox receipt', original_inbox: first.address },
      ],
      [`storedEmailsByAddress_${second.id}`]: [
        { ...message, subject: 'Second inbox receipt', original_inbox: second.address },
      ],
      readEmails: {},
    },
  });
  await openInTab(page, 'First inbox receipt');
  await click(page, {
    role: 'button',
    name: en.address.nextAddress,
    exact: true,
    within: '[data-mainview]',
  });
  await openInTab(page, 'Second inbox receipt');
  await page.expect(TABS, WAIT).toHaveCount(2);
  const read = async () =>
    ((await ext.storage.get('readEmails')).readEmails ?? {}) as Record<string, boolean>;
  await retry(async () =>
    expect(await read()).toMatchObject({
      'demo.user@example.com_42': true,
      'second@example.com_42': true,
    })
  );
  await click(page, tab('First inbox receipt'));
  await page.expect(inList('Second inbox receipt'), WAIT).toBeVisible();
  await click(page, {
    role: 'button',
    name: en.inbox.emailActions.markUnread,
    exact: true,
    within: '[data-message-tab-panel]',
  });
  await page.expect(TABS, WAIT).toHaveCount(1);
  await page.expect(tab('Second inbox receipt')).toBeVisible();
  await retry(async () => {
    const stored = await read();
    expect([!!stored['demo.user@example.com_42'], !!stored['second@example.com_42']]).toEqual([
      false,
      true,
    ]);
  });
  // Another extension surface removes the message while this tab remains open.
  await ext.storage.set({ 'storedEmailsByAddress_demo-inbox-2': [] });
  await page.expect({ css: '[data-message-tabs]' }, WAIT).toHaveCount(0);
  await page.expect({ css: '[data-message-scroll]' }).toHaveCount(0);
  await page.reload();
  await page.expect('[data-mainview]', WAIT).toBeVisible();
  await page.expect({ css: '[data-message-tabs]' }).toHaveCount(0);
  await page.close();
});
