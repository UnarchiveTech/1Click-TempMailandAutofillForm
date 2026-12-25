import { afterAll, beforeEach, expect, mock, test } from 'bun:test';

afterAll(() => mock.restore());
const store: Record<string, unknown> = {};
const session: Record<string, unknown> = {};
const read = (bag: Record<string, unknown>, keys: string | string[] | null) =>
  structuredClone(
    keys === null
      ? bag
      : Object.fromEntries(
          (Array.isArray(keys) ? keys : [keys])
            .filter((key) => key in bag)
            .map((key) => [key, bag[key]])
        )
  );
const local = {
  get: async (keys: string | string[] | null) => read(store, keys),
  set: async (values: Record<string, unknown>) => {
    Object.assign(store, structuredClone(values));
  },
  remove: async (keys: string | string[]) => {
    for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
  },
};
const ext = { storage: { local } };
mock.module('wxt/browser', () => ({
  browser: {
    runtime: { id: 'backup-account-test' },
    storage: {
      local,
      session: {
        get: async (keys: string | string[]) => read(session, keys),
        set: async (values: Record<string, unknown>) => {
          Object.assign(session, structuredClone(values));
        },
      },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  },
}));
mock.module('@/utils/storage/vault-lock.js', () => ({ isVaultLocked: async () => false }));
const {
  buildBackupPayload,
  encryptBackupPayload,
  decryptBackupPayload,
  dataContainsSecrets,
  stripSecretsFromData,
  reencryptPayloadToLocalKey,
  importBackup,
} = await import('@/features/settings/backup-actions.js');
const {
  saveAccountNote,
  decryptAccountNote,
  loadAccountWorkspace,
  mergeAccountWorkspaces,
  ACCOUNT_WORKSPACE_LIMITS,
} = await import('@/features/accounts/account-workspace.js');
const { MASTER_KEY_ID, clearCachedMasterKey } = await import('@/utils/security/crypto.js');
const selection = { categories: ['savedLogins' as const], conflictPolicy: 'merge' as const };
beforeEach(() => {
  for (const bag of [store, session]) for (const key of Object.keys(bag)) delete bag[key];
  clearCachedMasterKey();
});

test('backup classifies note-only accounts as secret-bearing and excludes notes on request', async () => {
  await saveAccountNote('shop.example', 'Private receipt instructions');
  const payload = await buildBackupPayload(ext, selection);
  expect(dataContainsSecrets(payload.data)).toBe(true);
  const stripped = stripSecretsFromData(payload.data);
  expect(dataContainsSecrets(stripped)).toBe(false);
  expect((stripped.accountWorkspace_v1 as { notes: object }).notes).toEqual({});
});
test('encrypted backup wraps and re-encrypts account notes for a different device key', async () => {
  await saveAccountNote('shop.example', 'Portable note');
  const payload = await buildBackupPayload(ext, selection);
  const file = await encryptBackupPayload(payload, 'strong backup password');
  expect(file.wrappedMasterKey).toBeTruthy();
  const restored = await decryptBackupPayload(file, 'strong backup password');
  delete store[MASTER_KEY_ID];
  delete session[MASTER_KEY_ID];
  clearCachedMasterKey();
  const remapped = await reencryptPayloadToLocalKey(
    restored,
    file.wrappedMasterKey,
    'strong backup password',
    file.salt,
    file.kdf
  );
  expect(remapped.reencrypted).toBe(true);
  expect(remapped.leftUntouched).toBe(0);
  const workspace = remapped.payload.data.accountWorkspace_v1 as { notes: Record<string, string> };
  expect(await decryptAccountNote(workspace.notes['shop.example'])).toBe('Portable note');
});
test('backup merge retains local notes while adding workflow metadata', async () => {
  await saveAccountNote('local.example', 'Keep local note');
  const incoming = {
    version: '3.0',
    exportDate: new Date().toISOString(),
    data: {
      accountWorkspace_v1: {
        version: 1,
        workflows: [
          {
            id: 'incoming',
            name: 'Prepare',
            domain: 'shop.example',
            identityId: '',
            provider: '',
            steps: ['open_site'],
            updatedAt: 1,
          },
        ],
        changes: [],
        notes: {},
      },
    },
  };
  await importBackup(ext, incoming, selection, async () => {});
  const workspace = await loadAccountWorkspace();
  expect(workspace.workflows.map((flow) => flow.id)).toEqual(['incoming']);
  expect(await decryptAccountNote(workspace.notes['local.example'])).toBe('Keep local note');
});
test('an over-capacity import merge is rejected instead of evicting local workflows', () => {
  const workflows = Array.from({ length: ACCOUNT_WORKSPACE_LIMITS.workflows }, (_, index) => ({
    id: `local-${index}`,
    name: 'Local',
    domain: 'shop.example',
    identityId: '',
    provider: '',
    steps: ['open_site'],
    updatedAt: 1,
  }));
  expect(() =>
    mergeAccountWorkspaces({ workflows }, { workflows: [{ ...workflows[0], id: 'new' }] })
  ).toThrow('account-limit');
  expect(workflows).toHaveLength(25);
});
