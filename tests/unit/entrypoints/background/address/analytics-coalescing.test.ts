import { afterAll, beforeEach, expect, mock, test } from 'bun:test';

afterAll(() => mock.restore());

let reads = 0;
let writes = 0;
let record: Record<string, unknown> = {};

mock.module('@/utils/storage/storage-keys.js', () => ({
  DEFAULT_ANALYTICS: {
    createdAt: 1,
    accountsCreated: 0,
    emailsReceived: 0,
    otpsDetected: 0,
    notificationsSent: 0,
    performance: { emailFetchTimes: [], providerLatency: {}, uiRenderTimes: [] },
    storageTrend: [],
  },
  getAnalyticsRecord: async () => {
    reads += 1;
    return structuredClone(record);
  },
  setAnalyticsRecord: async (next: Record<string, unknown>) => {
    writes += 1;
    record = structuredClone(next);
  },
}));

mock.module('@/utils/logger.js', () => ({
  log: () => {},
  logError: () => {},
  logWarn: () => {},
  logInfo: () => {},
  logDebug: () => {},
}));

const {
  invalidateAnalyticsCache,
  recordEmailRead,
  recordExtensionOpen,
  recordPageVisit,
  recordStorageTrend,
} = await import('@/entrypoints/background/address/analytics.js');

beforeEach(() => {
  // Drop the module's read-through cache so each test starts from storage.
  invalidateAnalyticsCache();
  reads = 0;
  writes = 0;
  record = {};
});

test('edits queued in one turn share one read and one write', async () => {
  // A popup boot fires these back to back; each used to read AND write the
  // whole record, so the same key was read 12-22 times per open.
  await Promise.all([
    recordExtensionOpen(),
    recordPageVisit('inbox' as never),
    recordPageVisit('inbox' as never),
    recordEmailRead(),
  ]);

  expect(reads).toBe(1);
  expect(writes).toBe(1);
  expect(record.extensionOpens).toBe(1);
  expect(record.emailsRead).toBe(1);
  expect((record.pageVisits as Record<string, number>).inbox).toBe(2);
});

test('an edit that changes nothing does not write the record', async () => {
  record = { storageTrend: [{ t: Date.now(), bytes: 10, emails: 1 }] };
  await recordStorageTrend(20, 2);
  expect(reads).toBe(1);
  expect(writes).toBe(0);
  expect((record.storageTrend as unknown[]).length).toBe(1);
});

test('a later turn reuses the cached record but still writes its edit', async () => {
  await recordEmailRead();
  expect([reads, writes]).toEqual([1, 1]);
  // Write-through keeps the cache current, so the follow-up edit costs a write
  // but no second read of the same key.
  await recordEmailRead();
  expect([reads, writes]).toEqual([1, 2]);
  expect(record.emailsRead).toBe(2);
});
