/**
 * Ported from the Playwright spec backup-import-local: restores a backup through the
 * real import dialog. BACKUP_AUDIT_FILE names a private one; without it a small
 * sample is used.
 */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { TestExtensionHandle } from 'extkitjs';
import { PRODUCT_TOUR_VERSION } from '../../src/features/product-tour/tour-types';
import en from '../../src/locales/en.json' with { type: 'json' };
import { API, button, until, WAIT } from './g4-kit';
import { BROWSER, launch, open } from './launch';

/** What the AUDIT and DETECT page scripts return. */
type Audit = Record<
  'actualAddresses' | 'expectedAddresses' | 'identities' | 'logins' | 'totalEmails' | 'cachedOtps',
  number
> &
  Record<
    | 'selectedIdentityRetained'
    | 'selectedProviderRetained'
    | 'languageRetained'
    | 'activeAddressValid',
    boolean
  > & {
    identityDifferences: object;
    loginDifferences: object;
    comparisons: { actual: unknown; expected: unknown; mismatches: object }[];
  };
type Detection = Record<'count' | 'otps' | 'invalidatedCachedOtps' | 'otpMismatches', number>;

setDefaultTimeout(180_000);

const SAMPLE = {
  version: '3.0',
  exportDate: '2026-12-01T00:00:00.000Z',
  data: {
    addresses: [
      {
        id: 'b1',
        address: 'restore@example.com',
        provider: 'guerrilla',
        status: 'active',
        accountStatus: 'active',
        createdAt: 1,
        expiresAt: 1900000000000,
      },
    ],
    activeAddressId: 'b1',
    selectedProvider: 'guerrilla',
    preferredLanguage: 'en',
    identities: [
      {
        id: 'i1',
        name: 'A',
        firstNames: 'A',
        lastNames: 'B',
        useRandomPassword: true,
        isDefault: true,
        createdAt: 1,
      },
    ],
    selectedIdentityId: 'i1',
    loginInfo: [],
    storedEmails: {
      'restore@example.com': [
        {
          id: 'm1',
          from: 'a@example.com',
          subject: 'Your code',
          body_plain: 'Your verification code: 482901',
          received_at: 1700000000000,
          otp: '482901',
          original_inbox: 'restore@example.com',
        },
      ],
    },
  },
};
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

// The audits run in the page. `chrome` answers promises in both browsers' extension pages.
const inPage = (source: string, data: unknown) => `(${source})(${JSON.stringify(data)})`;

const AUDIT = new Bun.Transpiler({ loader: 'ts' })
  .transformSync(`const audit = async (expected) => {
    const storage = await chrome.storage.local.get(null);
    const addresses = storage.addresses || [];
    const index = storage.emailStorageAddressIndex || {};
    const readMessages = (id: string) => {
      const wire = storage[\`storedEmailsByAddress_\${encodeURIComponent(id)}\`];
      if (Array.isArray(wire)) return wire;
      if (wire?.format !== 'email-records-v2') return [];
      return wire.keys.map((key: string) => {
        const message = storage[key];
        if (!message) throw new Error('Imported mailbox record is missing');
        return message;
      });
    };
    const recordDifferences = (name: 'identities' | 'loginInfo', excluded: string[]) => {
      const differences: Record<string, number> = {};
      for (const source of expected[name] || []) {
        const actual = (storage[name] || []).find((item: { id: string }) => item.id === source.id);
        for (const field of Object.keys(source)) {
          if (excluded.includes(field)) continue;
          if (JSON.stringify(actual?.[field]) !== JSON.stringify(source[field]))
            differences[field] = (differences[field] || 0) + 1;
        }
      }
      return differences;
    };
    const comparisons = Object.entries(expected.storedEmails || {}).map(([owner, input]) => {
      const id = Object.keys(index).find((key) => index[key].toLowerCase() === owner.toLowerCase());
      const actual = readMessages(id || '');
      const originals = input as Array<Record<string, unknown>>;
      const byId = new Map(
        actual.map((message: Record<string, unknown>) => [String(message.id), message])
      );
      const mismatches: Record<string, number> = {};
      for (const source of originals) {
        const restored = byId.get(String(source.id)) as Record<string, unknown> | undefined;
        if (!restored) {
          mismatches.missing = (mismatches.missing || 0) + 1;
          continue;
        }
        for (const field of Object.keys(source)) {
          if (JSON.stringify(restored[field]) !== JSON.stringify(source[field]))
            mismatches[field] = (mismatches[field] || 0) + 1;
        }
      }
      return { expected: originals.length, actual: actual.length, mismatches };
    });
    return {
      expectedAddresses: expected.addresses?.length || 0,
      actualAddresses: addresses.length,
      identities: (storage.identities || []).length,
      logins: (storage.loginInfo || []).length,
      identityDifferences: recordDifferences('identities', ['customPassword']),
      loginDifferences: recordDifferences('loginInfo', ['password', 'totpSecret']),
      droppedLoginPasswords: (expected.loginInfo || []).filter(
        (source: { id: string; password?: string }) =>
          source.password &&
          !(storage.loginInfo || []).find(
            (item: { id: string; password?: string }) => item.id === source.id
          )?.password
      ).length,
      selectedIdentityRetained: storage.selectedIdentityId === expected.selectedIdentityId,
      selectedProviderRetained: storage.selectedProvider === expected.selectedProvider,
      languageRetained: storage.preferredLanguage === expected.preferredLanguage,
      activeAddressValid: addresses.some(
        (address: { id: string }) => address.id === storage.activeAddressId
      ),
      comparisons,
      totalEmails: comparisons.reduce((sum, bag) => sum + bag.actual, 0),
      cachedOtps: Object.keys(index)
        .flatMap(readMessages)
        .filter((message: { otp?: string }) => !!message.otp).length,
    };
  };`);
const DETECT = new Bun.Transpiler({ loader: 'ts' })
  .transformSync(`const detect = async (expected) => {
    const state = await chrome.storage.local.get(null);
    const index = state.emailStorageAddressIndex || {};
    const readMessages = (key: string) => {
      const wire = state[key];
      if (Array.isArray(wire)) return wire;
      if (wire?.format !== 'email-records-v2') return [];
      return wire.keys.map((ref: string) => {
        const message = state[ref];
        if (!message) throw new Error('Rescanned mailbox record is missing');
        return message;
      });
    };
    let otps = 0,
      invalidatedCachedOtps = 0,
      links = 0,
      mismatches = 0,
      count = 0;
    for (const [owner, source] of Object.entries(expected.storedEmails || {})) {
      const id = Object.keys(index).find((key) => index[key].toLowerCase() === owner.toLowerCase());
      const bag = [
        ...readMessages(\`storedEmailsByAddress_\${encodeURIComponent(id || '')}\`),
        ...readMessages(\`archivedEmailsByAddress_\${encodeURIComponent(id || '')}\`),
      ];
      count += bag.length;
      for (const original of source as Array<{ id: string; otp?: string }>) {
        const message = bag.find((item: { id: string }) => String(item.id) === String(original.id));
        if (message?.otp && message.otp !== original.otp) mismatches++;
        if (original.otp && !message?.otp) invalidatedCachedOtps++;
        if (message?.otp) otps++;
        if (message?.magicLinks?.length) links++;
      }
    }
    const bagCounts = Object.entries(state)
      .filter(
        ([key]) =>
          key.startsWith('storedEmailsByAddress_') || key.startsWith('archivedEmailsByAddress_')
      )
      .map(([key]) => ({
        archived: key.startsWith('archived'),
        count: readMessages(key).length,
      }));
    return {
      count,
      otps,
      invalidatedCachedOtps,
      linkMessages: links,
      otpMismatches: mismatches,
      bagCounts,
    };
  };`);
const source = (code: string) =>
  code
    .trim()
    .replace(/^const \w+ = /, '')
    .replace(/;$/, '');

const COUNT = `(async () => {
  const state = await chrome.storage.local.get(null);
  return Object.entries(state)
    .filter(([key]) => key.startsWith('storedEmailsByAddress_') || key.startsWith('archivedEmailsByAddress_'))
    .reduce((sum, [, value]) => sum + (Array.isArray(value) ? value.length
      : value?.format === 'email-records-v2' && Array.isArray(value.keys) ? value.keys.length : 0), 0);
})()`;

test(`${BROWSER}: a local backup restores through the real import dialog`, async () => {
  let file = path.resolve(process.env.BACKUP_AUDIT_FILE || '');
  if (!process.env.BACKUP_AUDIT_FILE) {
    file = path.join(tmpdir(), `backup-sample-${crypto.randomUUID()}.json`);
    await writeFile(file, JSON.stringify(SAMPLE));
  }
  const backup = JSON.parse(await readFile(file, 'utf8'));
  const errors: string[] = [];
  // Keep provider, AI and WebDAV endpoints unreachable during the audit.
  await ext.route('https://*', 'abort');
  const page = await open(ext, 'popup.html', { width: 1440, height: 1000 });
  await ext.storage.clear();
  // An empty profile, with onboarding already done so it cannot cover the dialog.
  await ext.storage.set({
    productTourCompleted: true,
    productTourVersion: PRODUCT_TOUR_VERSION,
    pendingProductTour: false,
  });
  await page.goto('app.html');
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  await ext.storage.set({ developerSettings: { enableLogging: true } });
  await page.click(button(en.backup.importTitle), WAIT);
  const dialog = { role: 'dialog', name: en.backup.importTitle, exact: true };
  await page.expect(dialog, WAIT).toBeVisible();
  await page.setInputFiles('[role="dialog"] input[type="file"]', file);
  const says = (text: string) => ({ text, exact: true, within: dialog });
  await page.expect(says(en.backup.chooseWhatToImport), WAIT).toBeVisible();
  await page.click(button(en.common.continue, dialog));
  await page.expect(says(en.backup.confirmTitle), WAIT).toBeVisible();
  await page.click(button(en.backup.importAction, dialog));
  await page.expect(says(en.backup.importComplete), { timeoutMs: 30_000 }).toBeVisible();
  const audit = await page.evaluate<Audit>(inPage(source(AUDIT), backup.data));
  expect(audit.actualAddresses).toBe(audit.expectedAddresses);
  expect(audit.identities).toBe(backup.data.identities?.length || 0);
  expect(audit.logins).toBe(backup.data.loginInfo?.length || 0);
  expect(audit.identityDifferences).toEqual({});
  expect(audit.loginDifferences).toEqual({});
  expect(audit.selectedIdentityRetained).toBe(true);
  expect(audit.selectedProviderRetained).toBe(true);
  expect(audit.languageRetained).toBe(true);
  expect(audit.activeAddressValid).toBe(true);
  for (const bag of audit.comparisons) {
    expect(bag.actual).toBe(bag.expected);
    expect(bag.mismatches).toEqual({});
  }
  expect(errors).toEqual([]);
  // The dialog may have closed on its own; dismiss it by keyboard if not.
  if (await page.find(dialog)) await page.keyboard.press('Escape');
  await page.expect(dialog, { timeoutMs: 5000 }).toBeHidden();
  await page.goto('app.html?view=mailbox');
  await page.expect('[data-mainview]', WAIT).toBeVisible();
  const total = () => page.evaluate<number>(COUNT);
  expect(await until(total, (n) => n === audit.totalEmails)).toBe(audit.totalEmails);
  const start = Date.now();
  const rescan = await page.evaluate<{ success: boolean; scanned: number }>(
    `${API}.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true })`
  );
  expect(rescan.success).toBe(true);
  expect(rescan.scanned).toBe(audit.totalEmails);
  const detection = await page.evaluate<Detection>(inPage(source(DETECT), backup.data));
  const detectionMs = Date.now() - start;
  expect(detection.count).toBe(audit.totalEmails);
  expect(detection.otps + detection.invalidatedCachedOtps).toBe(audit.cachedOtps);
  expect(detection.otpMismatches).toBe(0);
  if (audit.cachedOtps > 0) expect(detection.otps).toBeGreaterThan(0);
  expect(detectionMs).toBeLessThan(5000);
  await page.close();
});
