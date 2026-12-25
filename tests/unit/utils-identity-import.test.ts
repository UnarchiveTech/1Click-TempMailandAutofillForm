import { describe, expect, test } from 'bun:test';
import { exportIdentitiesToCSV, parseIdentitiesCSV } from '@/utils/email/csv-export.js';
import type { Identity } from '@/utils/types.js';

const identity: Identity = {
  id: 'a1',
  name: 'Work, "main"',
  firstNames: '=Alex',
  lastNames: 'Morgan\nJr',
  phone: '+1 555 0100',
  useRandomPassword: false,
  isDefault: true,
  createdAt: 1,
};

describe('identity CSV import', () => {
  test('reads back what the export wrote', () => {
    const [parsed] = parseIdentitiesCSV(exportIdentitiesToCSV([identity]), 5);
    expect(parsed).toMatchObject({
      id: 'a1',
      name: 'Work, "main"',
      firstNames: '=Alex',
      lastNames: 'Morgan\nJr',
      phone: '+1 555 0100',
      useRandomPassword: true,
      isDefault: false,
      createdAt: 5,
    });
  });

  test('ignores a file with other columns', () => {
    expect(parseIdentitiesCSV('folder,type\n"x","login"')).toEqual([]);
  });
});
