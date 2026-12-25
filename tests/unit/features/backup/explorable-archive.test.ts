import { describe, expect, test } from 'bun:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  encryptedExplorableArchive,
  explorableArchive,
  readArchiveBackup,
  readZipBackup,
} from '@/features/backup/explorable-archive.js';
import type { BackupFileV3 } from '@/features/settings/backup-actions.js';

describe('explorable backup ZIP', () => {
  const payload: BackupFileV3 = {
    version: '3.0',
    exportDate: new Date(0).toISOString(),
    categories: 'all',
    data: {
      mailTimeFormat: '12',
      identities: [],
      addresses: [{ id: 'id1', address: 'example@example.com', provider: 'guerrilla' }],
      storedEmails: {
        id1: [
          {
            id: '1',
            received_at: 0,
            subject: '日本語 😊',
            raw_source: 'Subject: 日本語 😊\r\n\r\nOriginal bytes\r\n',
          },
        ],
      },
      archivedEmails: {
        id1: [{ id: '1', received_at: 0, subject: '日本語 😊', body_plain: 'Archived content' }],
      },
    },
  };
  test('canonical restore, separate settings and address EML folders agree', () => {
    const bytes = explorableArchive(payload, ['mailTimeFormat']);
    const files = unzipSync(bytes);
    expect(JSON.parse(readArchiveBackup(bytes))).toEqual(payload);
    expect(JSON.parse(strFromU8(files['settings/mailTimeFormat.json']))).toBe('12');
    const emls = Object.keys(files).filter((path) => path.endsWith('.eml'));
    expect(emls).toHaveLength(2);
    expect(emls.every((path) => path.includes('example@example.com-1/'))).toBe(true);
    expect(emls.some((path) => path.includes('/inbox/') && path.includes('日本語 😊'))).toBe(true);
    expect(strFromU8(files[emls.find((path) => path.includes('/inbox/')) || ''])).toBe(
      'Subject: 日本語 😊\r\n\r\nOriginal bytes\r\n'
    );
    expect(emls.some((path) => path.includes('/archived/'))).toBe(true);
  });
  test('unsafe/colliding names cannot create traversal paths or overwrite messages', () => {
    const archive = explorableArchive(
      {
        ...payload,
        data: {
          storedEmails: {
            '../../outside': [
              { id: 'same', subject: '../duplicate', received_at: 0 },
              { id: 'same', subject: '../duplicate', received_at: 0 },
            ],
          },
        },
      },
      []
    );
    const paths = Object.keys(unzipSync(archive));
    expect(paths.some((path) => path.includes('../') || path.startsWith('/'))).toBe(false);
    expect(paths.filter((path) => path.endsWith('.eml'))).toHaveLength(2);
  });
  test('import ignores supplementary files and refuses missing canonical entry', () => {
    expect(() => readArchiveBackup(zipSync({ '../backup.json': strToU8('{}') }))).toThrow();
    const bytes = zipSync({
      'backup.json': strToU8(JSON.stringify(payload)),
      '../ignored': strToU8('not extracted'),
    });
    expect(JSON.parse(readArchiveBackup(bytes))).toEqual(payload);
    expect(() => readArchiveBackup(strToU8('not a zip'))).toThrow();
  });
  test('Argon2id protects the ZIP password and import validates it', async () => {
    const canonical = {
      version: '3.0',
      encrypted: true as const,
      salt: 'test-salt',
      ciphertext: 'protected-restore',
    };
    const bytes = await encryptedExplorableArchive(
      payload,
      ['mailTimeFormat'],
      canonical,
      'Example-password-712'
    );
    expect(await readZipBackup(bytes)).toBeNull();
    await expect(readZipBackup(bytes, 'wrong-password')).rejects.toThrow();
    expect(JSON.parse((await readZipBackup(bytes, 'Example-password-712')) || '')).toEqual(
      canonical
    );
    const { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } = await import(
      '@zip.js/zip.js/lib/zip-core-custom.js'
    );
    const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false });
    try {
      const entries = await reader.getEntries();
      expect(entries.length).toBeGreaterThan(4);
      const marker = entries.filter((entry) => entry.filename.startsWith('1click-argon2id-v1-'));
      expect(marker).toHaveLength(1);
      expect(marker[0].encrypted).toBe(false);
      const protectedEntries = entries.filter((entry) => entry !== marker[0]);
      expect(protectedEntries.every((entry) => entry.encrypted && !entry.zipCrypto)).toBe(true);
      const encryptedEntry = protectedEntries.find((entry) => entry.filename === 'backup.json');
      if (!encryptedEntry || encryptedEntry.directory) throw new Error('Missing backup');
      await expect(
        encryptedEntry.getData(new Uint8ArrayWriter(), { password: 'Example-password-712' })
      ).rejects.toThrow();
      expect(entries.some((entry) => entry.filename.includes('日本語'))).toBe(false);
      expect(entries.some((entry) => entry.filename.includes('example@example.com'))).toBe(false);
      expect(entries.filter((entry) => entry.filename.endsWith('.eml'))).toHaveLength(2);
    } finally {
      await reader.close();
    }
  });
  test('reads legacy password-protected ZIPs', async () => {
    const { ZipWriter, Uint8ArrayReader, Uint8ArrayWriter } = await import(
      '@zip.js/zip.js/lib/zip-core-custom.js'
    );
    const writer = new ZipWriter(new Uint8ArrayWriter(), {
      password: 'legacy-password',
      useWebWorkers: false,
    });
    await writer.add('backup.json', new Uint8ArrayReader(strToU8(JSON.stringify(payload))));
    const bytes = await writer.close();
    expect(await readZipBackup(bytes)).toBeNull();
    expect(JSON.parse((await readZipBackup(bytes, 'legacy-password')) || '')).toEqual(payload);
  });
  test('the ZIP reader accepts ordinary ZIP without requiring a password', async () => {
    expect(JSON.parse((await readZipBackup(explorableArchive(payload, []))) || '')).toEqual(
      payload
    );
  });
});
