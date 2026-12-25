import { expect, test } from 'bun:test';
import { evaluateGroup, evaluateRules } from '@/features/automation/engine.js';
import {
  addressRuleModel,
  mailboxRuleModel,
  siteRuleModel,
} from '@/features/automation/rule-model.js';
import {
  encodeAddressNoteTemplate,
  renderAddressNote,
  renderForwardTemplate,
} from '@/features/automation/templates.js';
import type { Address, Email } from '@/utils/types.js';

test('all scopes use ordered, typed action plans and support action guards', () => {
  const base = { id: 'first', name: 'First', enabled: true, createdAt: 1, updatedAt: 1 };
  const mail = [
    ...evaluateRules(
      [
        {
          ...base,
          field: 'subject',
          contains: 'receipt',
          label: 'Work',
          forwardTo: 'me@example.com',
          continueMatching: true,
        },
        { ...base, id: 'next', field: 'subject', contains: 'receipt', label: 'Other' },
        { ...base, id: 'ignored', field: 'subject', contains: 'receipt', label: 'Ignored' },
      ] as Parameters<typeof mailboxRuleModel>[0][],
      'mail.received',
      mailboxRuleModel,
      (conditions) => conditions.contains === 'receipt',
      (action) => action.kind !== 'forwardTo'
    ),
  ];
  expect(mail.map(({ rule, actions }) => [rule.id, rule.priority, actions])).toEqual([
    ['first', 0, [{ kind: 'label', values: { label: 'Work' } }]],
    ['next', 1, [{ kind: 'label', values: { label: 'Other' } }]],
  ]);
  const site = [
    ...evaluateRules(
      [{ ...base, domainPattern: 'example.com', addressReuse: 'replay' as const }],
      'site.lookup',
      siteRuleModel,
      () => true
    ),
  ];
  expect(site[0].actions).toEqual([{ kind: 'addressReuse', values: { addressReuse: 'replay' } }]);
  const address = [
    ...evaluateRules(
      [{ tag: 'Work', terms: 'example', color: '#123456', pinned: false }],
      'address.created',
      addressRuleModel,
      () => true
    ),
  ];
  expect(address[0].actions).toEqual([
    { kind: 'pinned', values: { pinned: false } },
    { kind: 'tag', values: {} },
  ]);
  expect(evaluateGroup('none', [false, undefined], (value) => value)).toBeUndefined();
});

test('the mailbox plan mirrors persisted effect order and keeps grouped message changes together', () => {
  const rule: Parameters<typeof mailboxRuleModel>[0] = {
    id: 'first',
    name: 'First',
    enabled: true,
    createdAt: 1,
    updatedAt: 1,
    field: 'subject',
    contains: 'receipt',
    autoArchiveDays: null,
    silenceNotifications: false,
    trigger: 'savedSearch.matched',
    savedSearchId: 'receipts',
    label: 'Work',
    forwardTo: 'me@example.com',
    exportFolder: 'receipts',
    readState: 'read',
    starred: 'star',
    effectOrder: ['export', 'message', 'forward'],
    stopOnError: true,
  };
  const plan = mailboxRuleModel(rule, 0);
  expect(plan.actions.map(({ kind }) => kind)).toEqual([
    'label',
    'autoArchiveDays',
    'notificationMode',
    'exportFolder',
    'readState',
    'starred',
    'forwardTo',
  ]);
  expect(plan.execution.stopOnError).toBe(true);
});

test('templates substitute selected fields once and ignore unknown or secret placeholders', () => {
  const mail = {
    from: 'a@example.com\r\nSubject: unexpected',
    subject: '{sender}',
    received_at: Date.UTC(2026, 10, 24),
  } as Email;
  expect(renderForwardTemplate('{sender} / {subject} / {date} / {otp}', mail)).toBe(
    'a@example.com Subject: unexpected / {sender} / 2026-11-24 / {otp}'
  );
  const address = {
    address: 'inbox@example.test',
    provider: 'burner',
    createdAt: Date.UTC(2026, 10, 24),
  } as Address;
  expect(
    renderAddressNote(encodeAddressNoteTemplate('{address} {domain} {provider} {date}'), address)
  ).toBe('inbox@example.test example.test burner 2026-11-24');
  expect(renderAddressNote('Keep literal {address}', address)).toBe('Keep literal {address}');
});
