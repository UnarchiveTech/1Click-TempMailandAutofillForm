import { LOCKS } from '../../src/utils/mutex';
import { commitMailboxPatch } from '../../src/utils/storage/mailbox-record-storage';
import { expect, readStoredTestMail, test } from './fixtures';

// This checks storage publication, so the inbox's provider must never start a
// real refresh while the popup reopens.
test.use({ legacyDemo: true });

test('legacy mail migrates through rescan, survives reopening, and publishes staged arrivals only with a manifest', async ({
  extensionPage: page,
}) => {
  const key = 'storedEmailsByAddress_demo-inbox-1';
  const seeded = await readStoredTestMail(page);
  const original = seeded.map(({ id, subject }) => ({ id, subject }));
  expect(original.length).toBeGreaterThan(0);
  await page.evaluate(
    ({ key, seeded }) => chrome.storage.local.set({ [key]: seeded, threadGrouping: false }),
    { key, seeded }
  );
  const result = await page.evaluate(async () =>
    chrome.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true })
  );
  expect(result.success).toBe(true);
  const migrated = await page.evaluate(async () => {
    const key = 'storedEmailsByAddress_demo-inbox-1';
    const { [key]: root } = await chrome.storage.local.get(key);
    const records = await chrome.storage.local.get(root.keys);
    return {
      format: root.format,
      messages: root.keys.map((ref: string) => ({
        id: records[ref].id,
        subject: records[ref].subject,
      })),
    };
  });
  expect(migrated.format).toBe('email-records-v2');
  expect(migrated.messages).toEqual(original);
  await page.reload();
  await expect(page.locator('[id^="email-button-"]').first()).toBeVisible();

  const arrival = page.locator('#email-button-migration-arrival');
  await page.exposeFunction('stageAndPublishMailbox', async () => {
    const messages = await readStoredTestMail(page);
    let manifestCommit: Record<string, unknown> = {};
    const write = (items: Record<string, unknown>) =>
      page.evaluate((items) => chrome.storage.local.set(items), items);
    await commitMailboxPatch(
      {
        get: (keys) => page.evaluate((keys) => chrome.storage.local.get(keys), keys),
        set: async (items) => {
          if (key in items) manifestCommit = items;
          else await write(items);
        },
      },
      {
        [key]: [
          {
            ...messages[0],
            id: 'migration-arrival',
            subject: '新しいメッセージ 🌍',
            received_at: Date.now(),
          },
          ...messages,
        ],
      }
    );
    expect(manifestCommit[key]).toMatchObject({ format: 'email-records-v2' });
    // Staged records belong to the next commit and must be invisible to readers.
    await expect(arrival).toHaveCount(0);
    await write(manifestCommit);
  });
  // Hold the same browser lock as runtime mailbox writers during both writes.
  await page.evaluate(
    (lock) =>
      navigator.locks.request(lock, () =>
        (
          window as unknown as { stageAndPublishMailbox: () => Promise<void> }
        ).stageAndPublishMailbox()
      ),
    `1click:${LOCKS.EMAILS_STORAGE}`
  );
  await expect(arrival).toBeVisible();
  await page.reload();
  expect((await readStoredTestMail(page)).map(({ id }) => id)).toContain('migration-arrival');
  await expect(arrival).toBeVisible();
});
