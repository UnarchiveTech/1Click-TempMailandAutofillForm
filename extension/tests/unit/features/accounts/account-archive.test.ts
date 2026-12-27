import { afterAll, expect, mock, test } from 'bun:test';

afterAll(() => mock.restore());
mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      onChanged: { addListener: () => {} },
      local: { get: async () => ({}) },
      session: { get: async () => ({}) },
    },
    runtime: { id: 'archive-test' },
  },
}));
const { sealAccountArchive, openAccountArchive, MAX_ACCOUNT_ARCHIVE_BYTES } = await import(
  '@/features/accounts/account-archive.js'
);
const payload = () => ({
  format: '1click-account-archive' as const,
  version: 1 as const,
  domain: 'shop.example',
  exportedAt: '2026-10-22T10:00:00.000Z',
  logins: [
    {
      domain: 'shop.example',
      timestamp: 1,
      email: 'a@inbox.example',
      password: 'account-password',
      providerToken: 'must-not-export',
    },
  ],
  identities: [],
  messages: [
    {
      id: 'mail',
      received_at: 1,
      subject: '<script>inert text</script>',
      attachments: [
        {
          filename: 'receipt.pdf',
          mimeType: 'application/pdf',
          downloadUrl: 'https://private.example/token',
        },
      ],
    },
  ],
  note: 'Keep receipt',
  index: { loginCount: 99, identityCount: 99, messageCount: 99, attachmentCount: 99 },
});
test('portable archives round-trip with real Argon2id and AES-GCM and recompute their index', async () => {
  const archive = await sealAccountArchive(payload(), 'correct archive password');
  expect(archive.encrypted).toBe(true);
  expect(archive.kdf.algorithm).toBe('argon2id');
  expect(JSON.stringify(archive)).not.toContain('account-password');
  const opened = await openAccountArchive(JSON.stringify(archive), 'correct archive password');
  expect(opened.logins[0].password).toBe('account-password');
  expect(opened.logins[0].providerToken).toBeUndefined();
  expect(opened.messages[0].attachments?.[0].downloadUrl).toBeUndefined();
  expect(opened.index).toEqual({
    loginCount: 1,
    identityCount: 0,
    messageCount: 1,
    attachmentCount: 1,
  });
});
test('different salts produce different ciphertext and a wrong password cannot open it', async () => {
  const one = await sealAccountArchive(payload(), 'correct archive password');
  const two = await sealAccountArchive(payload(), 'correct archive password');
  expect(one.salt).not.toBe(two.salt);
  expect(one.ciphertext).not.toBe(two.ciphertext);
  await expect(openAccountArchive(JSON.stringify(one), 'wrong password')).rejects.toThrow();
});
test('short passwords, malformed records and excessive payload sizes fail before export', async () => {
  await expect(sealAccountArchive(payload(), 'short')).rejects.toThrow('account-password-length');
  await expect(
    sealAccountArchive(
      { ...payload(), logins: [{ domain: 'other.example', timestamp: 1 }] },
      'correct archive password'
    )
  ).rejects.toThrow('account-invalid-archive');
  await expect(
    sealAccountArchive(
      {
        ...payload(),
        messages: [
          { id: 'big', received_at: 1, body_plain: 'x'.repeat(MAX_ACCOUNT_ARCHIVE_BYTES) },
        ],
      },
      'correct archive password'
    )
  ).rejects.toThrow('account-archive-too-large');
});
test('unsupported KDF parameters and non-archive files are rejected', async () => {
  await expect(openAccountArchive('{}', 'password')).rejects.toThrow('account-invalid-archive');
  const archive = await sealAccountArchive(payload(), 'correct archive password');
  await expect(
    openAccountArchive(
      JSON.stringify({ ...archive, kdf: { ...archive.kdf, memoryKiB: 99999999 } }),
      'correct archive password'
    )
  ).rejects.toThrow('account-invalid-archive');
});

test('null message fields are omitted instead of failing the whole export', async () => {
  const messages = [{ id: 'mail', received_at: 1, subject: null, body_html: null }];
  const archive = await sealAccountArchive(
    { ...payload(), messages: messages as never },
    'correct archive password'
  );
  const opened = await openAccountArchive(JSON.stringify(archive), 'correct archive password');
  expect(opened.messages[0]).toEqual({ id: 'mail', received_at: 1, attachments: [] });
});
