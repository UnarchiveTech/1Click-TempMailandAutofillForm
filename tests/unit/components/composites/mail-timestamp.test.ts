import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { writable } from 'svelte/store';
import { addMessages, init } from 'svelte-i18n';
import en from '@/locales/en.json';
import { cleanupDom, renderComponent, unmountComponent } from '../../helpers/svelte-harness.js';

const now = new Date(2026, 9, 24, 23, 13).getTime();
const clock = writable(now);
const format = writable('24');
mock.module('@/utils/time/time-store.js', () => ({ useCurrentTime: () => clock }));
mock.module('@/utils/time/mail-time-preference.js', () => ({ mailTimeFormat: format }));
mock.module('@/utils/email/email-service.js', () => ({
  loadProviderConfig: (provider: string) => ({
    expiry: provider === 'known' ? { messageRetentionDuration: 3600000 } : {},
  }),
}));
afterAll(() => mock.restore());
addMessages('en', en);
init({ fallbackLocale: 'en', initialLocale: 'en' });
const mounted: unknown[] = [];
afterEach(async () => {
  for (const instance of mounted.splice(0)) await unmountComponent(instance);
  cleanupDom();
  clock.set(now);
  format.set('24');
});
async function render(
  mail: Record<string, unknown>,
  provider?: string,
  showUnread = false,
  details = false
) {
  const result = await renderComponent('src/ui/blocks/mail/MailTimestamp.svelte', {
    mail: { id: 'one', received_at: now - 7200000, ...mail },
    provider,
    showUnread,
    details,
  });
  mounted.push(result.instance);
  return result.target;
}
test('reader dates use separate rows and show the persisted deletion reason', async () => {
  const root = await render(
    {
      local_deleted: true,
      local_deleted_at: now - 3600000,
      local_deleted_reason: 'retention',
    },
    undefined,
    false,
    true
  );
  const [received, deleted] = Array.from(root.querySelectorAll('time'));
  expect(received?.textContent).toBe('Received Date: 24/10/2026, 09:13:00 PM (2 hours ago)');
  expect(deleted?.textContent).toBe(
    'Deleted Date: 24/10/2026, 10:13:00 PM (1 hour ago), Moved to Bin by the configured retention policy'
  );
});
test('live mail has received-only tooltip and no cloud-offline icon', async () => {
  const root = await render({});
  const stamp = root.querySelector('[data-mail-timestamp]');
  expect(stamp?.querySelector('svg')).toBeNull();
  expect(stamp?.getAttribute('data-tooltip')).toContain('Received:');
  expect(stamp?.getAttribute('data-tooltip')).not.toContain('Deleted:');
});
test('reader does not display an unverified Bin time as a deletion date', async () => {
  for (const mail of [
    { local_deleted_at: now - 3600000 },
    { local_bin_retention_started_at: now - 3600000 },
  ]) {
    const root = await render({ ...mail, local_deleted: true }, undefined, false, true);
    expect(root.querySelectorAll('time')).toHaveLength(1);
    expect(root.textContent).toContain('Received Date:');
    expect(root.textContent).not.toContain('Deleted Date:');
  }
});
test('list unread dots follow time and are absent for read mail and reader metadata', async () => {
  const unread = await render({ unread: true }, undefined, true);
  expect(
    unread.querySelector('time')?.nextElementSibling?.hasAttribute('data-mail-unread-dot')
  ).toBe(true);
  expect(
    (await render({ unread: false }, undefined, true)).querySelector('[data-mail-unread-dot]')
  ).toBeNull();
  expect((await render({ unread: true })).querySelector('[data-mail-unread-dot]')).toBeNull();
});

test('deletion information uses only the actual deletion field and declared retention', async () => {
  const root = await render({ local_only: true, server_deleted_at: now - 3600000 }, 'known');
  const stamp = root.querySelector('[data-mail-timestamp]');
  expect(stamp?.querySelector('svg')?.nextElementSibling?.tagName.toLowerCase()).toBe('time');
  expect(stamp?.lastElementChild?.tagName.toLowerCase()).toBe('time');
  expect(stamp?.getAttribute('data-tooltip')).toContain('\nDeleted:');
  expect(stamp?.getAttribute('data-tooltip')).toContain('automatically deleted after');
});
test('polling observation and local Bin timestamps are never presented as server deletion', async () => {
  const root = await render(
    {
      local_only: true,
      local_only_since: now - 10000,
      local_deleted_at: now - 20000,
      stored_at: now - 30000,
    },
    'unknown'
  );
  const tooltip = root.querySelector('[data-mail-timestamp]')?.getAttribute('data-tooltip');
  expect(tooltip).not.toContain('Deleted:');
  expect(tooltip).not.toContain('automatically');
});
test('future or pre-arrival deletion timestamps are suppressed', async () => {
  for (const server_deleted_at of [now + 1000, now - 99999999, NaN]) {
    const root = await render({ local_only: true, server_deleted_at });
    expect(root.querySelector('[data-mail-timestamp]')?.getAttribute('data-tooltip')).not.toContain(
      'Deleted:'
    );
  }
});
test('clock and preference changes update mounted timestamps and tooltip', async () => {
  const root = await render({ received_at: now - 30000 });
  expect(root.querySelector('time')?.textContent).toBe('New');
  clock.set(now + 60000);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(root.querySelector('time')?.textContent).toBe('1m ago');
  clock.set(now + 3600000);
  format.set('12');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(root.querySelector('time')?.textContent).toBe('Yesterday, 11:12 PM');
});
