import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

import type { RuntimeMessageSender } from '@/utils/types';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});
/**
 * decryptStoredCustomPassword replaces the raw text-carrying decryptData
 * primitive: the background must load the ciphertext from extension storage
 * itself (by source) instead of accepting it in the message, so a page-originated
 * message never carries ciphertext.
 *
 * NOTE: message-handler imports `browser` from 'wxt/browser', so we install
 * the fake via bun's `mock.module` BEFORE the dynamic import (same approach as
 * check-emails-bulk.test.ts / hard-reset-flag.test.ts).
 */

// Initialized at module scope: the background logger calls storage.local.get
// during message-handler's import, before any beforeEach has run.
const initialFixture = () => ({
  passwordSettings: { useCustom: true, customPassword: 'not-really-encrypted' },
  identities: [{ id: 'identity-1', useRandomPassword: false, customPassword: 'blob' }],
});
const storageFixture: Record<string, unknown> = initialFixture();

const storageGet = mock(async (key: string | string[]) => {
  if (typeof key === 'string') return { [key]: storageFixture[key] };
  const out: Record<string, unknown> = {};
  for (const k of key) out[k] = storageFixture[k];
  return out;
});

// runtime.id is required: wxt/browser falls back to `chrome` when the global
// browser lacks it, and test files share one process - every fake must carry
// the id so the first module load pins a sane runtime.
const mockBrowser = {
  storage: { local: { get: storageGet } },
  runtime: { id: 'test-extension' },
  commands: {},
  tabs: {},
};
mock.module('wxt/browser', () => ({ browser: mockBrowser }));

// `enc:<x>` stands for a ciphertext the unlocked vault opens to `<x>`; every
// other value goes to the real decrypt.
const realCrypto = { ...(await import('@/utils/security/crypto.js')) };
const decryptSpy = mock(async (value: string) =>
  value.startsWith('enc:') ? value.slice(4) : realCrypto.decrypt(value)
);
mock.module('@/utils/security/crypto.js', () => ({ ...realCrypto, decrypt: decryptSpy }));

const { handlers } = await import('@/entrypoints/background/runtime/message-handler.js');

type SendResponse = (response: unknown) => void;

/** Content-script sender on a tab whose hostname matches the claimed domain. */
const sender: RuntimeMessageSender = {
  id: 'ext-id',
  url: 'https://example.com/login',
  tab: { id: 1, url: 'https://example.com/login' },
};

function callHandler(message: Record<string, unknown>): Promise<unknown> {
  return new Promise((resolve) => {
    const handler = handlers.decryptStoredCustomPassword as unknown as (
      msg: Record<string, unknown>,
      s: RuntimeMessageSender,
      respond: SendResponse
    ) => Promise<void>;
    handler(message, sender, resolve).catch(() =>
      resolve({ success: false, error: 'handler threw' })
    );
  });
}

function messageFor(
  source: 'passwordSettings' | 'identity',
  extra?: Record<string, unknown>
): Record<string, unknown> {
  return { type: 'decryptStoredCustomPassword', source, domain: 'example.com', ...extra };
}

describe('decryptStoredCustomPassword storage scoping', () => {
  beforeEach(() => {
    Object.assign(storageFixture, initialFixture());
    decryptSpy.mockClear();
    storageGet.mockReset();
    storageGet.mockImplementation(async (key: string | string[]) => {
      if (typeof key === 'string') return { [key]: storageFixture[key] };
      const out: Record<string, unknown> = {};
      for (const k of key) out[k] = storageFixture[k];
      return out;
    });
  });

  test('passwordSettings source rejects an unencrypted stored value', async () => {
    const resp = (await callHandler(messageFor('passwordSettings'))) as {
      success?: boolean;
      decrypted?: string;
      error?: string;
    };
    expect(storageGet).toHaveBeenCalledWith('passwordSettings');
    expect(resp.success).toBe(false);
    expect(resp.decrypted).toBeUndefined();
  });

  test('passwordSettings source: ciphertext-shaped values reach real decryption', async () => {
    // A ciphertext-shaped blob must NOT pass through the legacy-plaintext
    // gate - it reaches decrypt(), which fails (locked / key unavailable in
    // this env) and reports the failure instead of leaking the raw value.
    storageFixture.passwordSettings = {
      useCustom: true,
      customPassword: 'AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyAh',
    };
    const resp = (await callHandler(messageFor('passwordSettings'))) as {
      success?: boolean;
      decrypted?: string;
      error?: string;
    };
    expect(storageGet).toHaveBeenCalledWith('passwordSettings');
    expect(resp.success).toBe(false);
    expect(resp.decrypted).toBeUndefined();
    // Failed at the decrypt step, not at a pre-load guard.
    expect(decryptSpy).toHaveBeenCalledWith('AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyAh');
    expect(resp.error).not.toBe('errors.validationError');
  });

  test('returns the decrypted stored password', async () => {
    storageFixture.passwordSettings = { useCustom: true, customPassword: 'enc:global-secret' };
    expect(await callHandler(messageFor('passwordSettings'))).toEqual({
      success: true,
      decrypted: 'global-secret',
    });
  });

  test('refuses a background tab and a switched-off password', async () => {
    storageFixture.passwordSettings = { useCustom: false, customPassword: 'enc:global-secret' };
    expect(await callHandler(messageFor('passwordSettings'))).toEqual({
      success: false,
      error: 'errors.validationError',
    });

    storageFixture.passwordSettings = { useCustom: true, customPassword: 'enc:global-secret' };
    const hidden = await new Promise((resolve) => {
      void (handlers.decryptStoredCustomPassword as unknown as (...args: unknown[]) => unknown)(
        messageFor('passwordSettings'),
        { ...sender, tab: { ...sender.tab, active: false } },
        resolve
      );
    });
    expect(hidden).toEqual({ success: false, error: 'errors.validationError' });
    expect(decryptSpy).not.toHaveBeenCalled();
  });

  test('a domain override applies to its own domain only', async () => {
    storageFixture.identities = [
      {
        id: 'identity-1',
        useRandomPassword: false,
        customPassword: 'enc:base-secret',
        domainFieldOverrides: { 'example.com': { customPassword: 'enc:example-secret' } },
      },
    ];
    expect(await callHandler(messageFor('identity', { identityId: 'identity-1' }))).toEqual({
      success: true,
      decrypted: 'example-secret',
    });

    const other = await new Promise((resolve) => {
      void (handlers.decryptStoredCustomPassword as unknown as (...args: unknown[]) => unknown)(
        messageFor('identity', { identityId: 'identity-1', domain: 'other.net' }),
        { id: 'ext-id', url: 'https://other.net/', tab: { id: 2, url: 'https://other.net/' } },
        resolve
      );
    });
    expect(other).toEqual({ success: true, decrypted: 'base-secret' });
  });

  test('passwordSettings source returns Custom password not set when unset', async () => {
    storageFixture.passwordSettings = {};
    const resp = await callHandler(messageFor('passwordSettings'));
    expect(resp).toEqual({ success: false, error: 'errors.validationError' });
  });

  test('identity source rejects an unencrypted stored value', async () => {
    const resp = (await callHandler(messageFor('identity', { identityId: 'identity-1' }))) as {
      success?: boolean;
      decrypted?: string;
      error?: string;
    };
    expect(storageGet).toHaveBeenCalledWith('identities');
    expect(resp.success).toBe(false);
    expect(resp.decrypted).toBeUndefined();
  });

  test('identity source rejects an unknown identityId', async () => {
    const resp = await callHandler(messageFor('identity', { identityId: 'nope' }));
    expect(resp).toEqual({ success: false, error: 'errors.validationError' });
  });

  test('identity source rejects an identity that uses a random password', async () => {
    // useRandomPassword with NO effective custom password (base or per-domain
    // override): there is nothing to decrypt - the guard fires.
    storageFixture.identities = [{ id: 'identity-1', useRandomPassword: true }];
    const resp = await callHandler(messageFor('identity', { identityId: 'identity-1' }));
    expect(resp).toEqual({ success: false, error: 'errors.validationError' });
  });

  test('identity source: a per-domain customPassword override wins over useRandomPassword', async () => {
    // The base identity is random-password-only, but the page's domain carries
    // a customPassword override - the OVERRIDE ciphertext must be resolved
    // (reach the decrypt step) instead of tripping the random-password guard.
    storageFixture.identities = [
      {
        id: 'identity-1',
        useRandomPassword: true,
        domainFieldOverrides: { 'example.com': { customPassword: 'override-blob' } },
      },
    ];
    const resp = (await callHandler(messageFor('identity', { identityId: 'identity-1' }))) as {
      success?: boolean;
      decrypted?: string;
      error?: string;
    };
    expect(storageGet).toHaveBeenCalledWith('identities');
    expect(resp.success).toBe(false);
    expect(resp.decrypted).toBeUndefined();
    expect(decryptSpy).toHaveBeenCalledWith('override-blob');
    expect(resp.error).not.toBe('errors.validationError');
  });

  test('identity source returns Custom password not set when the identity has none', async () => {
    storageFixture.identities = [{ id: 'identity-1', useRandomPassword: false }];
    const resp = await callHandler(messageFor('identity', { identityId: 'identity-1' }));
    expect(resp).toEqual({ success: false, error: 'errors.validationError' });
  });

  test('the sender gate runs before any storage load', async () => {
    const resp = await callHandler({
      type: 'decryptStoredCustomPassword',
      source: 'passwordSettings',
      domain: 'attacker.net',
    });
    expect(resp).toEqual({ success: false, error: 'errors.domainMismatch' });
    expect(storageGet).not.toHaveBeenCalled();
  });
});
