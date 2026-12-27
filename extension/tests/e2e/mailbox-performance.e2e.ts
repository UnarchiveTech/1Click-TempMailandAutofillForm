import { emailPollRevisions } from '../../src/utils/email/email-poll-delta';
import { dismissFirstRunTour, expect, test } from './fixtures';

test.use({ legacyDemo: true });

test('cold hydration preserves hidden full-text matches and rejects untrusted display hints', async ({
  extensionPage: page,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    const key = 'storedEmailsByAddress_demo-inbox-1';
    const now = Math.floor(Date.now() / 1000);
    const messages = Array.from({ length: 70 }, (_, i) => ({
      id: `hydrate-${i}`,
      received_at: now - i,
      from: 'notice@example.test',
      subject: `Complete message ${i}`,
      body_html: `<p>${'Complete ordinary text. '.repeat(100)}tail-needle-${i}</p>`,
      hasMagicLink: false,
      original_inbox: 'demo.user@example.com',
      displayEvidence: {
        version: 1,
        fingerprint: 'untrusted',
        body: 'Wrong cached body',
        subject: 'Wrong cached subject',
        senderName: 'Wrong sender',
        magicLinks: [],
      },
    }));
    await chrome.storage.local.set({
      [key]: messages,
      emailStorageMetadata: {
        'demo-inbox-1': { messageCount: messages.length, unreadCount: messages.length },
      },
      favicon_error_cache: { 'example.test': { timestamp: Date.now(), resolutionVersion: 4 } },
    });
  });
  await page.reload();
  await expect(page.locator('#email-button-hydrate-0')).toContainText('Complete message 0');
  const search = page.locator('#inbox-search-input');
  await page.locator('[data-mailbox-open-search]').click();
  await search.fill('tail-needle-69');
  const rows = page.locator('.mailbox-action-row-compact[data-marquee-id]');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Complete message 69');
  await expect(rows.first()).not.toContainText('Wrong cached subject');
  await search.fill('');
  const searchActions = page.locator('[data-search-actions]');
  await expect(search).toHaveValue('');
  await expect(rows.first()).toContainText('Complete message 0');
  await expect(rows).toHaveCount(50);
  await searchActions.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.locator('#email-button-hydrate-0')).toBeVisible();
  const virtualRows = page.locator('[data-virtual-row-index]');
  expect(await virtualRows.count()).toBeLessThanOrEqual(12);
  const list = page.getByRole('region', { name: 'Email list', exact: true });
  await list.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(page.locator('#email-button-hydrate-69')).toBeVisible();
});

test('poll delta preserves legacy full replies and sends changed bodies without losing unchanged mail', async ({
  extensionPage: page,
}) => {
  const messages = await page.evaluate(async () => {
    const key = 'storedEmailsByAddress_demo-inbox-1';
    const stored = await chrome.storage.local.get(key);
    const initial = stored[key];
    const second = { ...initial[0], id: 'unchanged-neighbour', subject: 'Second message' };
    const messages = [...initial, second];
    await chrome.storage.local.set({ [key]: messages });
    return messages;
  });
  const knownMessages = await emailPollRevisions(messages);
  const result = await page.evaluate(
    async ({ messages, knownMessages }) => {
      const addressId = 'demo-inbox-1';
      const key = `storedEmailsByAddress_${addressId}`;
      const unchanged = await chrome.runtime.sendMessage({
        type: 'checkEmails',
        addressId,
        knownMessages,
      });
      const full = await chrome.runtime.sendMessage({ type: 'checkEmails', addressId });
      messages[0] = {
        ...messages[0],
        subject: 'Updated subject 🌍',
        body_html: '<p>Updated complete message</p>',
      };
      await chrome.storage.local.set({ [key]: messages });
      const changed = await chrome.runtime.sendMessage({
        type: 'checkEmails',
        addressId,
        knownMessages,
      });
      return {
        unchanged,
        fullCount: full.messages.length,
        originalCount: messages.length,
        changed,
        changedId: messages[0].id,
      };
    },
    { messages, knownMessages }
  );
  expect(result.unchanged).toEqual({ success: true, messages: [] });
  expect(result.fullCount).toBe(result.originalCount);
  expect(result.changed.success).toBe(true);
  expect(result.changed.messages).toHaveLength(1);
  expect(result.changed.messages[0].id).toBe(result.changedId);
  expect(result.changed.messages[0].body_html).toBe('<p>Updated complete message</p>');
  await expect(page.locator(`#email-button-${result.changedId}`)).toContainText('Updated subject');
});
