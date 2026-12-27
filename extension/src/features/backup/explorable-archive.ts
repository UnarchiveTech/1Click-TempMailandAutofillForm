import { deflateSync, Inflate, strFromU8, strToU8, Unzip, UnzipInflate, zipSync } from 'fflate';
import { generateSingleEMLContent } from '@/features/address/inbox-export.js';
import type { BackupFileV3, EncryptedBackupFile } from '@/features/settings/backup-actions.js';
import { emailExportFilename } from '@/utils/email/export-filename.js';
import { emailSubjectText } from '@/utils/email/mail-subject.js';
import { BaseExtensionError, ErrorCode } from '@/utils/errors.js';
import type { Address, Email } from '@/utils/types.js';

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_ENTRIES = 20000;
const ZIP_KDF_PREFIX = '1click-argon2id-v1-';

async function deriveZipPassword(password: string, salt: Uint8Array): Promise<string> {
  const { deriveArgon2id } = await import('@/utils/security/crypto.js');
  const derived = await deriveArgon2id(`zip-password-v1\u0000${password}`, salt);
  try {
    return Array.from(derived, (byte) => byte.toString(16).padStart(2, '0')).join('');
  } finally {
    derived.fill(0);
  }
}

/** Human-readable copies are supplementary; backup.json is the restore authority. */
function archiveEntries(
  payload: BackupFileV3,
  settingsKeys: readonly string[],
  hideMailNames = false
): Record<string, Uint8Array> {
  const entries: Record<string, Uint8Array> = Object.create(null);
  let total = 0;
  let count = 0;
  const add = (path: string, text: string) => {
    const bytes = strToU8(text);
    total += bytes.length;
    if (total > MAX_BYTES || ++count > MAX_ENTRIES) throw new Error('errors.backupTooLarge');
    entries[path] = bytes;
  };
  add('backup.json', JSON.stringify(payload, null, 2));
  add(
    'index.json',
    JSON.stringify(
      {
        format: '1click-explorable-backup',
        version: 1,
        restoreEntry: 'backup.json',
        directories: ['settings', 'data', 'mail'],
        attachmentContent: 'stored-raw-mime-or-metadata-only',
        encrypted: false,
      },
      null,
      2
    )
  );
  const settings = new Set(settingsKeys);
  for (const [key, value] of Object.entries(payload.data)) {
    if (key === 'storedEmails' || key === 'archivedEmails') continue;
    add(
      `${settings.has(key) ? 'settings' : 'data'}/${emailExportFilename(key)}.json`,
      JSON.stringify(value, null, 2)
    );
  }
  const addresses = Array.isArray(payload.data.addresses)
    ? (payload.data.addresses as Address[])
    : [];
  const byKey = new Map(
    addresses.flatMap((address) => [
      [address.id, address] as const,
      [address.address.toLowerCase(), address] as const,
    ])
  );
  const folders = new Map<string, string>();
  let addressIndex = 0;
  for (const [bagName, category] of [
    ['storedEmails', 'inbox'],
    ['archivedEmails', 'archived'],
  ] as const) {
    const bags = payload.data[bagName];
    if (!bags || typeof bags !== 'object' || Array.isArray(bags)) continue;
    for (const [key, messages] of Object.entries(bags)) {
      if (!Array.isArray(messages)) continue;
      const account = byKey.get(key) || byKey.get(key.toLowerCase());
      const addressName = account?.address || key;
      // Numeric suffix prevents case-insensitive/sanitized-path collisions.
      if (!folders.has(key)) {
        addressIndex += 1;
        folders.set(
          key,
          hideMailNames
            ? `inbox-${addressIndex}`
            : `${emailExportFilename(addressName, 'inbox', 100)}-${addressIndex}`
        );
      }
      const folder = folders.get(key);
      for (const [index, mail] of (messages as Email[]).entries()) {
        add(
          hideMailNames
            ? `mail/${folder}/${category}/${String(index + 1).padStart(5, '0')}.eml`
            : `mail/${folder}/${category}/${String(index + 1).padStart(5, '0')}-${emailExportFilename(emailSubjectText(mail), 'email', 110)}.eml`,
          generateSingleEMLContent(account || ({ address: addressName } as Address), mail)
        );
      }
    }
  }
  return entries;
}

export function explorableArchive(
  payload: BackupFileV3,
  settingsKeys: readonly string[]
): Uint8Array {
  return zipSync(archiveEntries(payload, settingsKeys), { level: 6 });
}

/** Standard WinZip AES-256 AE-2 for every entry; no ZipCrypto downgrade. */
export async function encryptedExplorableArchive(
  payload: BackupFileV3,
  settingsKeys: readonly string[],
  canonical: EncryptedBackupFile,
  password: string
): Promise<Uint8Array> {
  const { ZipWriter, Uint8ArrayReader, Uint8ArrayWriter } = await import(
    '@zip.js/zip.js/lib/zip-core-custom.js'
  );
  const entries = archiveEntries(payload, settingsKeys, true);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(salt, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const zipPassword = await deriveZipPassword(password, salt);
  entries['backup.json'] = strToU8(JSON.stringify(canonical, null, 2));
  entries['index.json'] = strToU8(
    JSON.stringify(
      {
        format: '1click-explorable-backup',
        version: 1,
        restoreEntry: 'backup.json',
        encrypted: true,
      },
      null,
      2
    )
  );
  const writer = new ZipWriter(new Uint8ArrayWriter(), {
    encryptionStrength: 3,
    zipCrypto: false,
    useWebWorkers: false,
  });
  await writer.add(`${ZIP_KDF_PREFIX}${saltHex}`, new Uint8ArrayReader(new Uint8Array(0)));
  for (const [name, bytes] of Object.entries(entries)) {
    if (bytes.length > MAX_BYTES) throw new Error('errors.backupTooLarge');
    // Reuse the existing local compressor; no worker, WASM or remote codec.
    await writer.add(name, new Uint8ArrayReader(deflateSync(bytes, { level: 6 })), {
      passThrough: 'compressed',
      compressionMethod: 8,
      uncompressedSize: bytes.length,
      password: zipPassword,
    });
  }
  const output = await writer.close();
  if (output.length > MAX_BYTES) throw new Error('errors.backupTooLarge');
  return output;
}

/** Null means the canonical entry requires a password. No supplementary entry is read. */
export async function readZipBackup(bytes: Uint8Array, password?: string): Promise<string | null> {
  if (bytes.length > MAX_BYTES) throw new Error('errors.backupTooLarge');
  const { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } = await import(
    '@zip.js/zip.js/lib/zip-core-custom.js'
  );
  const reader = new ZipReader(new Uint8ArrayReader(bytes), {
    useWebWorkers: false,
    checkAuthenticationCode: true,
  });
  try {
    let canonical: import('@zip.js/zip.js').FileEntry | undefined;
    let saltHex: string | undefined;
    let count = 0;
    for await (const entry of reader.getEntriesGenerator()) {
      if (++count > MAX_ENTRIES) throw new Error('errors.backupTooLarge');
      if (entry.filename.startsWith(ZIP_KDF_PREFIX)) {
        const salt = entry.filename.slice(ZIP_KDF_PREFIX.length);
        if (
          saltHex ||
          !/^[0-9a-f]{32}$/.test(salt) ||
          entry.directory ||
          entry.encrypted ||
          entry.uncompressedSize !== 0
        )
          throw new Error('errors.backupInvalidJson');
        saltHex = salt;
        continue;
      }
      if (entry.filename !== 'backup.json' || entry.directory) continue;
      if (canonical) throw new Error('errors.backupInvalidJson');
      canonical = entry;
    }
    if (!canonical) throw new Error('errors.backupInvalidJson');
    if (canonical.uncompressedSize > MAX_BYTES || canonical.compressedSize > MAX_BYTES)
      throw new Error('errors.backupTooLarge');
    if (canonical.encrypted && !password) return null;
    if (saltHex && !canonical.encrypted) throw new Error('errors.backupInvalidJson');
    const archivePassword =
      saltHex && password
        ? await deriveZipPassword(
            password,
            Uint8Array.from(saltHex.match(/../g) || [], (hex) => Number.parseInt(hex, 16))
          )
        : password;
    let compressed: Uint8Array;
    try {
      compressed = await canonical.getData(new Uint8ArrayWriter(), {
        password: archivePassword,
        passThrough: 'compressed',
        checkAuthenticationCode: true,
      });
    } catch {
      throw new BaseExtensionError(
        'errors.backupDecryptionFailed',
        ErrorCode.BACKUP_DECRYPTION_FAILED
      );
    }
    if (canonical.compressionMethod === 0) return strFromU8(compressed);
    if (canonical.compressionMethod !== 8) throw new Error('errors.backupInvalidJson');
    let total = 0;
    const chunks: Uint8Array[] = [];
    const inflater = new Inflate((data) => {
      total += data.length;
      if (total > MAX_BYTES) throw new Error('errors.backupTooLarge');
      chunks.push(data);
    });
    for (let offset = 0; offset < compressed.length; offset += 16384)
      inflater.push(
        compressed.subarray(offset, offset + 16384),
        offset + 16384 >= compressed.length
      );
    if (total !== canonical.uncompressedSize) throw new Error('errors.backupInvalidJson');
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.length;
    }
    return strFromU8(output);
  } finally {
    await reader.close();
  }
}

/** Read only the canonical entry, without extracting paths or expanding other files. */
export function readArchiveBackup(bytes: Uint8Array): string {
  if (bytes.length > MAX_BYTES) throw new Error('errors.backupTooLarge');
  let found = false;
  let finished = false;
  let failure: Error | null = null;
  let total = 0;
  const chunks: Uint8Array[] = [];
  const unzip = new Unzip((file) => {
    if (file.name !== 'backup.json') return;
    if (found) {
      failure = new Error('errors.backupInvalidJson');
      return;
    }
    found = true;
    if (file.originalSize !== undefined && file.originalSize > MAX_BYTES) {
      failure = new Error('errors.backupTooLarge');
      return;
    }
    file.ondata = (error, data, final) => {
      if (failure) return;
      if (error) {
        failure = error;
        return;
      }
      total += data.length;
      if (total > MAX_BYTES) {
        failure = new Error('errors.backupTooLarge');
        file.terminate();
        return;
      }
      chunks.push(data);
      finished = final;
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  try {
    for (let offset = 0; offset < bytes.length && !failure; offset += 16384)
      unzip.push(bytes.subarray(offset, offset + 16384), offset + 16384 >= bytes.length);
  } catch {
    throw new Error('errors.backupInvalidJson');
  }
  if (failure) throw failure;
  if (!found || !finished) throw new Error('errors.backupInvalidJson');
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return strFromU8(output);
}
