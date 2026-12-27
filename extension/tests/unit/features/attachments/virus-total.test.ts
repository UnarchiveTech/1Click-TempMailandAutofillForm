import { afterAll, beforeEach, expect, mock, test } from 'bun:test';

afterAll(() => mock.restore());
const store: Record<string, unknown> = {};
let hasPermission = true;
const inbox = 'person@example.com';
const message = {
  id: '1',
  original_inbox: inbox,
  raw_source:
    'Content-Type: multipart/mixed; boundary="b"\r\n\r\n--b\r\nContent-Type: application/octet-stream; name="a.bin"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="a.bin"\r\n\r\nYWJj\r\n--b--\r\n',
  attachments: [{ filename: 'a.bin', mimeType: 'application/octet-stream' }],
};
mock.module('wxt/browser', () => ({
  browser: {
    storage: { local: { get: async () => ({ ...store }) } },
    permissions: { contains: async () => hasPermission },
  },
}));
mock.module('@/utils/storage/storage-write.js', () => ({
  writeWithRetry: async (values: Record<string, unknown>) => {
    Object.assign(store, values);
  },
}));
mock.module('@/utils/storage/storage-keys.js', () => ({
  getEmailMaps: async () => ({ storedEmails: { [inbox]: [message] }, archivedEmails: {} }),
  resolveBagKey: (_map: unknown, address: string) => address,
}));
mock.module('@/utils/security/crypto.js', () => ({
  decryptSecret: async (value: string) => (value === 'locked' ? '' : 'a'.repeat(64)),
}));
mock.module('@/utils/provider/instance-validation.js', () => ({
  isSafeFetchUrlWithDns: async () => ({ ok: true }),
}));
const { checkAttachmentReputation, hashAttachment } = await import(
  '@/features/attachments/virus-total.js'
);
const sha256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
let requests: Array<{ url: string; init?: RequestInit }> = [];
let status = 200;
let responseHash = sha256;
const originalFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = originalFetch;
});
beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  Object.assign(store, { virusTotalEnabled: true, virusTotalApiKey: '_enc_:test' });
  requests = [];
  status = 200;
  hasPermission = true;
  responseHash = sha256;
  globalThis.fetch = mock(async (url, init) => {
    requests.push({ url: String(url), init });
    return new Response(
      JSON.stringify({
        data: {
          attributes: {
            sha256: responseHash,
            last_analysis_stats: { malicious: 1, suspicious: 2, undetected: 60 },
            last_analysis_date: 1_700_000_000,
          },
        },
      }),
      { status }
    );
  }) as unknown as typeof fetch;
});
test('SHA-256 uses exact bytes', async () => {
  expect(await hashAttachment(new TextEncoder().encode('abc'))).toBe(sha256);
});
test('disabled by default does not fetch, hash or upload', async () => {
  delete store.virusTotalEnabled;
  expect(await checkAttachmentReputation(inbox, '1', 0)).toEqual({ status: 'disabled' });
  expect(requests).toHaveLength(0);
});
test('local MIME content only sends a hash GET and reuses its bounded report cache', async () => {
  const result = await checkAttachmentReputation(inbox, '1', 0);
  expect(result.status).toBe('report');
  expect(result.sha256).toBe(sha256);
  expect(result.malicious).toBe(1);
  expect(requests).toHaveLength(1);
  expect(requests[0].url).toBe(`https://www.virustotal.com/api/v3/files/${sha256}`);
  expect(requests[0].init?.method).toBe('GET');
  expect(requests[0].init?.body).toBeUndefined();
  expect(requests[0].init?.credentials).toBe('omit');
  expect(requests[0].init?.redirect).toBe('error');
  expect((await checkAttachmentReputation(inbox, '1', 0)).cached).toBe(true);
  expect(requests).toHaveLength(1);
});
test('a missing report remains unknown; it never triggers a file upload', async () => {
  status = 404;
  expect((await checkAttachmentReputation(inbox, '1', 0)).status).toBe('unknown');
  expect(requests).toHaveLength(1);
  expect(requests[0].init?.method).toBe('GET');
});
test('rate reservations survive requests and prevent repeated unknown queries', async () => {
  status = 404;
  await checkAttachmentReputation(inbox, '1', 0);
  expect((await checkAttachmentReputation(inbox, '1', 0)).status).toBe('rateLimited');
  expect(requests).toHaveLength(1);
});
test('daily quota refuses before network access', async () => {
  store.virusTotalQuota = { day: new Date().toISOString().slice(0, 10), count: 500 };
  expect((await checkAttachmentReputation(inbox, '1', 0)).status).toBe('rateLimited');
  expect(requests).toHaveLength(0);
});
test('locked keys and missing permission refuse without network access', async () => {
  store.virusTotalApiKey = 'locked';
  expect((await checkAttachmentReputation(inbox, '1', 0)).status).toBe('locked');
  store.virusTotalApiKey = '_enc_:test';
  hasPermission = false;
  expect((await checkAttachmentReputation(inbox, '1', 0)).status).toBe('permissionRequired');
  expect(requests).toHaveLength(0);
});
test('wrong inbox, missing message and invalid index cannot fetch an arbitrary attachment', async () => {
  expect((await checkAttachmentReputation('other@example.com', '1', 0)).status).toBe('missing');
  expect((await checkAttachmentReputation(inbox, '2', 0)).status).toBe('missing');
  expect((await checkAttachmentReputation(inbox, '1', -1)).status).toBe('missing');
  expect(requests).toHaveLength(0);
});
test('mismatched report hashes are not cached or displayed', async () => {
  responseHash = 'b'.repeat(64);
  expect((await checkAttachmentReputation(inbox, '1', 0)).status).toBe('unavailable');
  expect(store.virusTotalReports).toBeUndefined();
});
test('service throttling and rejected keys have distinct states', async () => {
  status = 429;
  expect((await checkAttachmentReputation(inbox, '1', 0)).status).toBe('rateLimited');
  delete store.virusTotalQuota;
  status = 401;
  expect((await checkAttachmentReputation(inbox, '1', 0)).status).toBe('keyRequired');
});
