/**
 * Session credential management for form autofill
 * Handles credential storage, formatting, and clipboard operations
 */

import { browser } from 'wxt/browser';
import { normalizeDomain } from '@/features/intelligence/storage.js';
import { copyToClipboardFromBackground } from '@/utils/clipboard/clipboard.js';
import { ValidationError } from '@/utils/errors.js';
import { tSync } from '@/utils/i18n/i18n-background.js';
import { logError } from '@/utils/logger.js';
import { withLock } from '@/utils/mutex.js';
import { isRecord } from '@/utils/storage/storage-keys.js';
import type { SessionCredentials } from '@/utils/types.js';
import { domainsShareSiteBoundary } from '@/utils/validation.js';

export interface UpdateCredentialsMessage {
  type: 'updateSessionCredentials';
  credentials: Partial<SessionCredentials>;
}

export interface MessageSender {
  tab?: { id?: number };
}

/** The one stored record, remembering which tab's signup it describes. */
type StoredSessionCredentials = SessionCredentials & { tabId?: number };

const CREDENTIAL_FIELDS = [
  'signupCredentialId',
  'website',
  'email',
  'username',
  'password',
  'name',
  'phone',
  'country',
  'gender',
  'dateOfBirth',
  'pin',
  'policyUrls',
] as const;
const MAX_FIELD_LENGTH = 4096;

/** Page paths send this payload, so keep only known, bounded string fields. */
function pickCredentialFields(value: unknown): SessionCredentials {
  const picked: Record<string, string> = {};
  if (!isRecord(value)) return picked;
  for (const key of CREDENTIAL_FIELDS) {
    const field = value[key];
    if (typeof field === 'string' && field.length <= MAX_FIELD_LENGTH) picked[key] = field;
  }
  return picked;
}

function sameSite(stored: string | undefined, next: string | undefined): boolean {
  if (!stored || !next) return true;
  return domainsShareSiteBoundary(normalizeDomain(stored), normalizeDomain(next));
}

/** Drop a tab's record once it closes (no `url`) or navigates to another site. */
export async function clearSessionCredentialsForTab(tabId: number, url?: string): Promise<void> {
  await withLock('session_credentials_lock', async () => {
    const result = await browser.storage.session.get('sessionCredentials');
    const stored = result.sessionCredentials as StoredSessionCredentials | undefined;
    if (stored?.tabId !== tabId) return;
    if (url && stored.website && sameSite(stored.website, url)) return;
    await browser.storage.session.remove('sessionCredentials');
  });
}

export async function handleUpdateSessionCredentials(
  message: UpdateCredentialsMessage,
  sender: MessageSender
): Promise<{ success: boolean; clipboardWritten?: boolean }> {
  const tabId = sender.tab?.id;
  if (tabId === undefined) {
    throw new ValidationError('Credentials can only be updated from a valid browser tab', {
      tabId,
    });
  }

  return withLock('session_credentials_lock', async () => {
    const sessionResult = await browser.storage.session.get('sessionCredentials');
    const stored: StoredSessionCredentials = isRecord(sessionResult.sessionCredentials)
      ? sessionResult.sessionCredentials
      : {};
    const autoCopyResult = await browser.storage.local.get('autoCopy');
    const autoCopy = typeof autoCopyResult.autoCopy === 'boolean' ? autoCopyResult.autoCopy : false;

    const incoming = pickCredentialFields(message.credentials);
    // Merge only a partial update of the same signup: another tab's or site's
    // fields must never end up beside these ones.
    const sameSignup =
      stored.tabId === tabId && sameSite(stored.website, incoming.website ?? stored.website);
    const updatedCredentials: StoredSessionCredentials = {
      ...(sameSignup ? stored : {}),
      ...incoming,
      tabId,
    };
    await browser.storage.session.set({ sessionCredentials: updatedCredentials });

    let clipboardWritten: boolean | undefined;
    if (autoCopy) {
      const clipboardText = buildCredentialsString(updatedCredentials);
      clipboardWritten = await writeToClipboard(clipboardText);
    }

    return { success: true, ...(clipboardWritten !== undefined && { clipboardWritten }) };
  });
}

export function buildCredentialsString(credentials: SessionCredentials): string {
  const fieldOrder = ['website', 'email', 'username', 'password', 'name', 'phone'] as const;
  // The clipboard block is user-visible text, so labels come from the active
  // locale (reusing the saved-login / identity field labels) instead of
  // hardcoded English. This module is background-bundle code, hence the
  // minimal i18n-background module.
  const fieldLabels: Record<(typeof fieldOrder)[number], string> = {
    website: tSync('savedLoginInfo.website'),
    email: tSync('savedLoginInfo.email'),
    username: tSync('identities.username'),
    password: tSync('savedLoginInfo.password'),
    name: tSync('savedLoginInfo.name'),
    phone: tSync('savedLoginInfo.phone'),
  };

  return fieldOrder
    .map((key) => {
      const value = credentials[key];
      return value ? `${fieldLabels[key]}: ${value}` : null;
    })
    .filter(Boolean)
    .join('\n');
}

export async function writeToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    // Delegate to centralized clipboard helper which uses verify-before-wipe
    // + hash-tracked background purge queue (retry/backoff), not a blind
    // setTimeout writeText(''). See src/utils/clipboard/clipboard.ts.
    return await copyToClipboardFromBackground(text);
  } catch (error: unknown) {
    logError(
      'Failed to copy credentials to clipboard:',
      undefined,
      error instanceof Error ? error : new Error(String(error))
    );
    return false;
  }
}
