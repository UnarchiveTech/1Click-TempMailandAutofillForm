import { expect, test } from 'bun:test';
import { getAddressColor } from '@/features/settings/address-color.js';

test('address colors use the stable ID and do not migrate old address keys', () => {
  let writes = 0;
  const persist = () => {
    writes++;
  };
  expect(
    getAddressColor(
      'a@example.com',
      'id-1',
      { 'id-1': '#123456', 'a@example.com': '#ffffff' },
      '',
      persist
    )
  ).toBe('#123456');
  expect(
    getAddressColor('a@example.com', undefined, { 'a@example.com': '#ffffff' }, '#abcdef', persist)
  ).toBe('#abcdef');
  expect(writes).toBe(0);
});
