import { expect, test } from 'bun:test';
import { decodeRuleCollections } from '@/features/automation/action-format.js';
import {
  AUTOMATION_RULES_KEY,
  migrateAutomationStorage,
  readAutomationStorage,
  writeAutomationStorage,
} from '@/features/automation/rule-storage.js';

function fixture() {
  const stored: Record<string, unknown> = {
    mailboxRules: [{ id: 'mail' }],
    siteRules: [{ id: 'site' }],
    addressTagRules: [{ tag: 'tag', noteCipher: 'encrypted' }],
  };
  const area = {
    get: async (keys: string[]) =>
      Object.fromEntries(keys.filter((key) => key in stored).map((key) => [key, stored[key]])),
    set: async (patch: Record<string, unknown>) => {
      Object.assign(stored, patch);
    },
    remove: async (keys: string[]) => {
      for (const key of keys) delete stored[key];
    },
  };
  return { area, stored };
}

test('one canonical rule record preserves concurrent scope edits and vault rotation', async () => {
  const { area, stored } = fixture();
  await Promise.all([
    migrateAutomationStorage(area),
    writeAutomationStorage({ siteRules: [{ id: 'edited-site' }] }, area),
    writeAutomationStorage({ mailboxRules: [{ id: 'edited-mail' }] }, area),
    writeAutomationStorage(
      {
        addressTagRules: [{ tag: 'tag', noteCipher: 'rotated' }],
        vaultConfig: { mode: 'password' },
      },
      area
    ),
  ]);
  expect<Record<string, unknown>>({
    ...stored,
    [AUTOMATION_RULES_KEY]: decodeRuleCollections(stored[AUTOMATION_RULES_KEY]),
  }).toEqual({
    [AUTOMATION_RULES_KEY]: {
      mailboxRules: [{ id: 'edited-mail' }],
      siteRules: [{ id: 'edited-site' }],
      addressTagRules: [{ tag: 'tag', noteCipher: 'rotated' }],
    },
    vaultConfig: { mode: 'password' },
  });
  expect(await readAutomationStorage(['siteRules'], area)).toEqual({
    siteRules: [{ id: 'edited-site' }],
  });
});

test('each scope writes an ordered action list and rejects cross-scope or duplicate actions', async () => {
  const { area, stored } = fixture();
  await writeAutomationStorage(
    {
      mailboxRules: [
        {
          id: 'mail',
          forwardTo: 'example@example.com',
          exportFolder: 'receipts',
          effectOrder: ['export', 'forward'],
          actionGuards: { exportFolder: { if: { join: 'all', children: [] } } },
        },
      ],
      siteRules: [{ id: 'site', autofill: 'off' }],
      addressTagRules: [{ tag: 'tag', noteCipher: 'encrypted', pinned: false }],
    },
    area
  );
  const raw = stored[AUTOMATION_RULES_KEY] as Record<string, { actions: unknown[] }[]>;
  expect(raw.mailboxRules[0]).toMatchObject({
    actions: [
      { kind: 'exportFolder', values: { exportFolder: 'receipts' }, guard: expect.any(Object) },
      { kind: 'forwardTo', values: { forwardTo: 'example@example.com' } },
    ],
  });
  expect(raw.mailboxRules[0]).not.toHaveProperty('forwardTo');
  expect(raw.siteRules[0]).toMatchObject({
    actions: [{ kind: 'autofill', values: { autofill: 'off' } }],
  });
  expect(raw.addressTagRules[0]).not.toHaveProperty('noteCipher');
  expect((await readAutomationStorage(['addressTagRules'], area)).addressTagRules).toMatchObject([
    { tag: 'tag', noteCipher: 'encrypted', pinned: false },
  ]);
  raw.siteRules[0].actions.push({
    kind: 'forwardTo',
    values: { forwardTo: 'foreign@example.com' },
  });
  expect((await readAutomationStorage(['siteRules'], area)).siteRules).toEqual([null]);
});

test('startup upgrades already grouped records and preserves their original scope data', async () => {
  const { area, stored } = fixture();
  stored[AUTOMATION_RULES_KEY] = { siteRules: [{ id: 'canonical-site', autofill: 'off' }] };
  await migrateAutomationStorage(area);
  expect(stored[AUTOMATION_RULES_KEY]).toEqual({
    siteRules: [
      { id: 'canonical-site', actions: [{ kind: 'autofill', values: { autofill: 'off' } }] },
    ],
  });
  expect(await readAutomationStorage(['siteRules'], area)).toEqual({
    siteRules: [{ id: 'canonical-site', autofill: 'off' }],
  });
});

test('interrupted cleanup cannot restore stale rule scopes', async () => {
  const { area, stored } = fixture();
  await writeAutomationStorage(
    { mailboxRules: [] },
    {
      ...area,
      remove: async () => {
        throw new Error('simulated interruption');
      },
    }
  );
  expect(stored.mailboxRules).toEqual([{ id: 'mail' }]);
  expect(await readAutomationStorage(['mailboxRules'], area)).toEqual({ mailboxRules: [] });
  await migrateAutomationStorage(area);
  expect(stored.mailboxRules).toBeUndefined();
  expect(await readAutomationStorage(['mailboxRules'], area)).toEqual({ mailboxRules: [] });
});
