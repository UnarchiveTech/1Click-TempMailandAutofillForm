import { browser } from 'wxt/browser';
import { buildRelatedMessages } from '@/features/login-info/related-messages.js';
import { decryptCredentials } from '@/features/login-info/saved-login-credentials.js';
import {
  ARGON2ID_KDF,
  decrypt,
  decryptWithKey,
  deriveKeyFromPassword,
  encryptWithKey,
  isSupportedArgon2idKdf,
  looksLikeCiphertext,
} from '@/utils/security/crypto.js';
import { MIN_PROTECTION_PASSWORD_LENGTH } from '@/utils/security/password-policy.js';
import { getEmailMaps } from '@/utils/storage/storage-keys.js';
import { arrayOrEmpty, isObjectRecord } from '@/utils/storage/storage-shape-guards.js';
import { isVaultLocked } from '@/utils/storage/vault-lock.js';
import type { CredentialsHistoryItem, Email, Identity } from '@/utils/types.js';
import { normalizeDomain } from '@/utils/validation.js';
import { decryptAccountNote, loadAccountWorkspace, safeAccountUrl } from './account-workspace.js';

export const MAX_ACCOUNT_ARCHIVE_BYTES = 20 * 1024 * 1024;
export interface AccountArchive {
  format: '1click-account-archive';
  version: 1;
  domain: string;
  exportedAt: string;
  logins: CredentialsHistoryItem[];
  identities: Identity[];
  messages: Email[];
  note: string;
  /** Explicit index: attachment contents exist only if retained in raw MIME. */
  index: {
    loginCount: number;
    identityCount: number;
    messageCount: number;
    attachmentCount: number;
  };
}
export interface AccountArchiveFile {
  format: '1click-account-archive';
  version: 1;
  encrypted: true;
  kdf: typeof ARGON2ID_KDF;
  salt: string;
  ciphertext: string;
}

const LOGIN_FIELDS = [
  'id',
  'domain',
  'timestamp',
  'email',
  'username',
  'name',
  'phone',
  'website',
  'password',
  'totpSecret',
  'identityId',
  'addressId',
  'signupStatus',
  'emailVerificationStatus',
  'emailVerifiedAt',
  'previousEmails',
] as const;
const IDENTITY_FIELDS = [
  'id',
  'name',
  'firstNames',
  'lastNames',
  'username',
  'useRandomPassword',
  'customPassword',
  'phone',
  'pin',
  'preferredEmail',
  'gender',
  'dateOfBirth',
  'country',
  'city',
  'state',
  'address',
  'isDefault',
  'createdAt',
] as const;
const MESSAGE_FIELDS = [
  'id',
  'subject',
  'body',
  'body_html',
  'body_plain',
  'raw_source',
  'from',
  'from_name',
  'received_at',
  'original_inbox',
  'archived',
  'local_archived',
  'hasAttachment',
] as const;
function project<T extends object>(value: T, fields: readonly string[]): Partial<T> {
  return Object.fromEntries(
    fields
      .filter((key) => Object.getOwnPropertyDescriptor(value, key) !== undefined)
      .map((key) => [key, (value as Record<string, unknown>)[key]])
  ) as Partial<T>;
}
function safeMessage(message: Email): Email {
  // Providers store absent fields as null; the archive format omits them.
  const fields = Object.fromEntries(
    Object.entries(project(message, MESSAGE_FIELDS)).filter(([, value]) => value !== null)
  ) as Partial<Email>;
  return {
    ...fields,
    id: message.id,
    received_at: message.received_at,
    attachments: Array.isArray(message.attachments)
      ? message.attachments
          .filter(
            (item) => item && typeof item.filename === 'string' && typeof item.mimeType === 'string'
          )
          .map((item) => ({
            filename: item.filename,
            mimeType: item.mimeType,
            partNumber: item.partNumber,
          }))
      : [],
  };
}

/** Parse only inert, bounded records. Attachment URLs and unknown fields are discarded. */
function validateArchive(value: unknown): AccountArchive {
  if (
    !isObjectRecord(value) ||
    value.format !== '1click-account-archive' ||
    value.version !== 1 ||
    typeof value.domain !== 'string' ||
    !safeAccountUrl(value.domain) ||
    typeof value.exportedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.exportedAt)) ||
    typeof value.note !== 'string' ||
    value.note.length > 2000 ||
    !Array.isArray(value.logins) ||
    !Array.isArray(value.identities) ||
    !Array.isArray(value.messages)
  )
    throw new Error('account-invalid-archive');
  if (
    [value.logins, value.identities, value.messages].some(
      (items) => items.length > 20000 || items.some((item) => !isObjectRecord(item))
    )
  )
    throw new Error('account-invalid-archive');
  const host = normalizeDomain(value.domain);
  const logins = value.logins.map((item) => {
    if (
      typeof item.domain !== 'string' ||
      normalizeDomain(item.domain) !== host ||
      typeof item.timestamp !== 'number' ||
      !Number.isFinite(item.timestamp)
    )
      throw new Error('account-invalid-archive');
    for (const key of [
      'id',
      'email',
      'username',
      'name',
      'phone',
      'website',
      'password',
      'totpSecret',
      'identityId',
      'addressId',
    ])
      if (item[key] !== undefined && item[key] !== null && typeof item[key] !== 'string')
        throw new Error('account-invalid-archive');
    if (
      item.previousEmails !== undefined &&
      (!Array.isArray(item.previousEmails) ||
        item.previousEmails.length > 20 ||
        item.previousEmails.some(
          (email: unknown) => typeof email !== 'string' || email.length > 254
        ))
    )
      throw new Error('account-invalid-archive');
    return project(item, LOGIN_FIELDS) as CredentialsHistoryItem;
  });
  const identities = value.identities.map((item) => {
    for (const key of ['id', 'name', 'firstNames', 'lastNames'])
      if (typeof item[key] !== 'string') throw new Error('account-invalid-archive');
    for (const key of IDENTITY_FIELDS)
      if (
        item[key] !== undefined &&
        item[key] !== null &&
        !['string', 'number', 'boolean'].includes(typeof item[key])
      )
        throw new Error('account-invalid-archive');
    return project(item, IDENTITY_FIELDS) as Identity;
  });
  const messages = value.messages.map((item) => {
    if (
      typeof item.id !== 'string' ||
      typeof item.received_at !== 'number' ||
      !Number.isFinite(item.received_at)
    )
      throw new Error('account-invalid-archive');
    for (const key of MESSAGE_FIELDS)
      if (
        item[key] !== undefined &&
        item[key] !== null &&
        !['string', 'number', 'boolean'].includes(typeof item[key])
      )
        throw new Error('account-invalid-archive');
    return safeMessage(item as unknown as Email);
  });
  return {
    format: '1click-account-archive',
    version: 1,
    domain: host,
    exportedAt: value.exportedAt,
    logins,
    identities,
    messages,
    note: value.note,
    index: {
      loginCount: logins.length,
      identityCount: identities.length,
      messageCount: messages.length,
      attachmentCount: messages.reduce(
        (sum, message) => sum + (message.attachments?.length || 0),
        0
      ),
    },
  };
}

/** Portable account secrets only; never include a provider token or device master key. */
export async function buildAccountArchive(domain: string): Promise<AccountArchive> {
  if (await isVaultLocked()) throw new Error('account-vault-locked');
  const host = normalizeDomain(domain);
  if (!safeAccountUrl(host)) throw new Error('account-invalid-site');
  const values = await browser.storage.local.get(['loginInfo', 'identities']);
  const raw = arrayOrEmpty<CredentialsHistoryItem>(values.loginInfo).filter(
    (login) => login && typeof login.domain === 'string' && normalizeDomain(login.domain) === host
  );
  const logins = await decryptCredentials(raw);
  if (logins.some((login) => login.passwordNeedsReentry))
    throw new Error('account-secret-unavailable');
  const ids = new Set(logins.map((login) => login.identityId).filter(Boolean));
  const identities = arrayOrEmpty<Identity>(values.identities)
    .filter((identity) => identity && ids.has(identity.id))
    .map((identity) => project(identity, IDENTITY_FIELDS) as Identity);
  for (const identity of identities)
    if (identity.customPassword) identity.customPassword = await decrypt(identity.customPassword);
  for (const login of logins) {
    for (const key of ['totpSecret'] as const)
      if (typeof login[key] === 'string' && looksLikeCiphertext(login[key]))
        login[key] = await decrypt(login[key]);
    delete login.passwordNeedsReentry;
  }
  const { storedEmails, archivedEmails } = await getEmailMaps();
  const messages = new Map<string, Email>();
  for (const login of logins)
    for (const entry of buildRelatedMessages(login, storedEmails, archivedEmails))
      messages.set(entry.key, entry.message);
  const state = await loadAccountWorkspace();
  const note = state.notes[host] ? await decryptAccountNote(state.notes[host]) : '';
  const result: AccountArchive = {
    format: '1click-account-archive',
    version: 1,
    domain: host,
    exportedAt: new Date().toISOString(),
    logins: logins.map((login) => project(login, LOGIN_FIELDS) as CredentialsHistoryItem),
    identities,
    messages: [...messages.values()].map(safeMessage),
    note,
    index: {
      loginCount: logins.length,
      identityCount: identities.length,
      messageCount: messages.size,
      attachmentCount: [...messages.values()].reduce(
        (sum, message) => sum + (message.attachments?.length || 0),
        0
      ),
    },
  };
  if (new TextEncoder().encode(JSON.stringify(result)).length > MAX_ACCOUNT_ARCHIVE_BYTES)
    throw new Error('account-archive-too-large');
  if (await isVaultLocked()) throw new Error('account-vault-locked');
  return validateArchive(result);
}
export async function sealAccountArchive(
  payload: AccountArchive,
  password: string
): Promise<AccountArchiveFile> {
  if (password.length < MIN_PROTECTION_PASSWORD_LENGTH || password.length > 65536)
    throw new Error('account-password-length');
  const serialized = JSON.stringify(validateArchive(payload));
  if (new TextEncoder().encode(serialized).length > MAX_ACCOUNT_ARCHIVE_BYTES)
    throw new Error('account-archive-too-large');
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  const key = await deriveKeyFromPassword(password, salt);
  return {
    format: '1click-account-archive',
    version: 1,
    encrypted: true,
    kdf: ARGON2ID_KDF,
    salt,
    ciphertext: await encryptWithKey(serialized, key),
  };
}
export async function openAccountArchive(text: string, password: string): Promise<AccountArchive> {
  if (new TextEncoder().encode(text).length > MAX_ACCOUNT_ARCHIVE_BYTES * 3)
    throw new Error('account-archive-too-large');
  const file: unknown = JSON.parse(text);
  if (
    !isObjectRecord(file) ||
    file.format !== '1click-account-archive' ||
    file.version !== 1 ||
    file.encrypted !== true ||
    !isSupportedArgon2idKdf(file.kdf) ||
    typeof file.salt !== 'string' ||
    typeof file.ciphertext !== 'string'
  )
    throw new Error('account-invalid-archive');
  const key = await deriveKeyFromPassword(password, file.salt, file.kdf);
  const plain = await decryptWithKey(file.ciphertext, key);
  if (new TextEncoder().encode(plain).length > MAX_ACCOUNT_ARCHIVE_BYTES)
    throw new Error('account-archive-too-large');
  return validateArchive(JSON.parse(plain));
}
