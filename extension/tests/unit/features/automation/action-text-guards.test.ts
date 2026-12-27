import { expect, test } from 'bun:test';
import {
  type ActionTextCondition,
  textActionAllowed,
  validTextActionGuards,
} from '@/features/automation/action-text-guards.js';

test('rejects empty, malformed, over-depth, and over-budget action groups', () => {
  const valid = (value: unknown) => validTextActionGuards(value, ['tag'], Boolean);
  let nested: ActionTextCondition = 'known';
  for (let depth = 0; depth < 4; depth++) nested = { join: 'all', children: [nested] };
  expect(valid({ tag: { if: nested } })).toBe(true);
  expect(valid({ tag: { if: { join: 'all', children: [nested] } } })).toBe(false);
  expect(valid({ tag: { unless: { join: 'none', children: [] } } })).toBe(false);
  expect(
    valid({ tag: { if: { join: 'any', children: Array.from({ length: 24 }, () => 'x') } } })
  ).toBe(false);
  expect(valid({ tag: { if: { join: 'all', children: [null] } } })).toBe(false);
});

test('unknown leaves do not pass a negated action condition', () => {
  expect(
    textActionAllowed({ unless: { join: 'any', children: ['unknown'] } }, () => undefined)
  ).toBe(false);
  expect(textActionAllowed({ if: { join: 'none', children: ['unknown'] } }, () => undefined)).toBe(
    false
  );
  expect(textActionAllowed({ if: 'old' }, (text) => text === 'old')).toBe(true);
});
