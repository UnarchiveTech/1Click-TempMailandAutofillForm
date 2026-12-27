import { expect, test } from 'bun:test';
import { createLocalMail } from '../../../../demo/server/local-mail';

test('local mail isolates inboxes and advances its message cursor', async () => {
  const mail = createLocalMail();
  const first = await mail.inbox.create();
  const second = await mail.inbox.create();
  expect(first.address).not.toBe(second.address);
  expect(first.address).toMatch(/^[a-f0-9]{12}@local\.test$/);
  const link = new URL('http://localhost/temp-mail/confirm.html#challenge');
  const config = {
    apiKey: 'local',
    senderEmail: 'auth@demo.unarchive.tech',
    senderName: 'Unarchive',
  };
  await mail.send(config, first.address, '123456', fetch, link);
  expect(await mail.inbox.read(second.token)).toEqual([]);
  const messages = await mail.inbox.read(first.token);
  expect(messages).toHaveLength(1);
  expect(messages[0].body_plain).toContain(link.href);
  expect(messages[0].subject).toContain('123456');
  expect(await mail.inbox.read(first.token, Number(messages[0].id))).toEqual([]);
  await expect(mail.send(config, 'unknown@local.test', '123456', fetch, link)).rejects.toThrow();
  await expect(mail.inbox.read('unknown')).rejects.toThrow();
  await expect(mail.inbox.create('unknown-provider')).rejects.toThrow();
  await expect(mail.inbox.create(first.provider, 'unknown-instance')).rejects.toThrow();
});

test('expired inboxes cannot receive or expose mail and sweeping preserves live inboxes', async () => {
  let clock = 1_000;
  const mail = createLocalMail(() => clock);
  const first = await mail.inbox.create();
  const config = {
    apiKey: 'local',
    senderEmail: 'auth@demo.unarchive.tech',
    senderName: 'Unarchive',
  };
  const link = new URL('http://localhost/temp-mail/confirm.html#challenge');
  await mail.send(config, first.address, '123456', fetch, link);
  clock += 29 * 60_000;
  const second = await mail.inbox.create();
  clock += 60_000;
  mail.sweepExpired();
  await expect(mail.inbox.read(first.token)).rejects.toThrow('local-inbox-not-found');
  await expect(mail.send(config, first.address, '123456', fetch, link)).rejects.toThrow(
    'local-delivery-failed'
  );
  await mail.send(config, second.address, '654321', fetch, link);
  expect(await mail.inbox.read(second.token)).toHaveLength(1);
});
