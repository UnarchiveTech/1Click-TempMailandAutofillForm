import { expect, test } from 'bun:test';
import { copyMessageEvidence, sameMessageEvidence } from '@/utils/email/message-evidence.js';

test('mutable nested data is independent while complete source evidence detects same-length edits', () => {
  const source = {
    body: 'Original',
    links: [{ url: 'https://example.test/one' }],
    absent: undefined,
  };
  const copy = copyMessageEvidence(source);
  expect(sameMessageEvidence(source, copy)).toBe(true);
  copy.links[0].url = 'https://example.test/two';
  expect(source.links[0].url).toBe('https://example.test/one');
  expect(sameMessageEvidence(source, copy)).toBe(false);
  expect(sameMessageEvidence({ body: 'Original' }, { body: 'Modified' })).toBe(false);
  expect(sameMessageEvidence({ absent: undefined }, {})).toBe(false);
  expect(sameMessageEvidence(new Array(1), new Array(2))).toBe(false);
});

test('sparse arrays, aliases, cycles and prototype-shaped data do not lose content', () => {
  const value: { cycle?: unknown; items: unknown[]; nested: object } = {
    items: new Array(3),
    nested: JSON.parse('{"__proto__":{"text":"data"}}'),
  };
  value.items[1] = value.nested;
  value.cycle = value;
  const copy = copyMessageEvidence(value);
  expect(copy.cycle).toBe(copy);
  expect(copy.items[1]).toBe(copy.nested);
  expect(0 in copy.items).toBe(false);
  expect(copy.items.length).toBe(3);
  expect(sameMessageEvidence(value, copy)).toBe(true);
  expect(Object.getOwnPropertyDescriptor(copy.nested, '__proto__')?.value).toEqual({
    text: 'data',
  });
});
