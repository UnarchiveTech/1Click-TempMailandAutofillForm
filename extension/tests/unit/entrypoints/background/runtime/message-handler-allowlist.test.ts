import { afterAll, describe, expect, mock, test } from 'bun:test';

import type { RuntimeMessageSender } from '@/utils/types';

afterAll(() => {
  mock.restore();
});

type Listener = (
  message: unknown,
  sender: RuntimeMessageSender,
  sendResponse: (response: unknown) => void
) => unknown;

let listener: Listener | null = null;

const mockBrowser = {
  storage: {
    local: { get: async () => ({}), set: async () => {} },
    session: { get: async () => ({}), set: async () => {} },
  },
  runtime: {
    id: 'test-own-extension',
    onMessage: {
      addListener(added: Listener) {
        listener = added;
      },
      removeListener() {},
    },
  },
  commands: { onCommand: { addListener() {}, removeListener() {} } },
  tabs: {},
};

mock.module('wxt/browser', () => ({ browser: mockBrowser }));

const { CONTENT_SCRIPT_ALLOWED_HANDLERS, HANDLER_KEYS, registerMessageHandler } =
  await import('@/entrypoints/background/runtime/message-handler.js');

/**
 * The exact set of handlers a content script (any web page) may call. Changing
 * it is a security decision: update this list deliberately, never to make the
 * test pass.
 */
const EXPECTED_CONTENT_SCRIPT_HANDLERS = [
  'advanceWizardStep',
  'applyUserAgentSpoof',
  'beginSignupAttempt',
  'classifyFieldFast',
  'clearSessionCredentials',
  'clearWizardSession',
  'completeAccountWorkflowReview',
  'completeOtpUse',
  // Answers only a frame whose browser-reported URL matches the code's sender.
  'claimOtp',
  'copySiteLoginPassword',
  'copyToClipboard',
  'createAddressWithGesture',
  'decryptStoredCustomPassword',
  'encryptData',
  'ensureContentRuntime',
  'findReusableIdentity',
  'findSiteReplay',
  'flagReturnToForm',
  'formPresence',
  'generateIdentityField',
  'generateLocaleAwarePhone',
  'generateLocaleExtras',
  'getActiveAddressMeta',
  'getAddresses',
  'getFieldMap',
  'getIconSvg',
  'getPerfReport',
  'getProvider',
  'getProviderDisplayName',
  'getSignupAttempt',
  'getSitePrivacySettings',
  'getStorageViaBg',
  'getWebmcpAccessStatus',
  'getWizardSession',
  'loadSmartAutofillSettings',
  // Only shortens the polling interval for a while; returns nothing.
  'mailExpected',
  'matchKindFromText',
  'openExtensionUi',
  'pickFreshestIdentity',
  'recordAutofillFailure',
  'recordAutofillOutcome',
  'recordAutofillSuccess',
  'recordEmailRead',
  'recordExtensionOpen',
  'recordFieldMapHit',
  'recordPageVisit',
  'recordSiteEmailDomainRejection',
  'removeLatestOtp',
  'getPageSettings',
  'setSiteAutofill',
  'recordOtpWait',
  'getUserAgentSpoof',
  'reportSignupProgress',
  'requestInboxCheck',
  'resolveDomainFieldOverrides',
  'routeIdentityForDomain',
  'saveLoginCredential',
  'setFieldMapCorrection',
  'setSitePrivacySetting',
  'setStorageViaBg',
  'shouldPreferReplay',
  'testConflictText',
  'translate',
  'updatePendingSignupUsername',
  'updateSessionCredentials',
  'upsertWizardSession',
  'webmcpTool',
];

const contentSender: RuntimeMessageSender = {
  id: 'test-own-extension',
  url: 'https://example.com/signup',
  tab: { id: 7, url: 'https://example.com/signup' },
  frameId: 0,
};

/** Sends through the real dispatcher and returns the synchronous response, if any. */
function dispatch(message: Record<string, unknown>): unknown[] {
  const responses: unknown[] = [];
  listener?.(message, contentSender, (response) => responses.push(response));
  return responses;
}

const denied = { success: false, error: 'errors.permissionDenied' };
const restricted = HANDLER_KEYS.filter((key) => !EXPECTED_CONTENT_SCRIPT_HANDLERS.includes(key));

describe('content-script message boundary', () => {
  test('the allow-list is exactly the reviewed list', () => {
    expect([...CONTENT_SCRIPT_ALLOWED_HANDLERS].sort()).toEqual(
      [...EXPECTED_CONTENT_SCRIPT_HANDLERS].sort()
    );
  });

  test('every allow-listed name is a registered handler', () => {
    for (const key of EXPECTED_CONTENT_SCRIPT_HANDLERS) expect(HANDLER_KEYS).toContain(key);
  });

  test('the dispatcher rejects every other handler from a content script', () => {
    registerMessageHandler();
    expect(listener).not.toBeNull();
    for (const sensitive of ['hardReset', 'deleteAddress', 'createAddress', 'resetAnalytics']) {
      expect(restricted).toContain(sensitive);
    }
    for (const key of restricted) {
      for (const field of ['type', 'action']) {
        expect({ key, field, responses: dispatch({ [field]: key }) }).toEqual({
          key,
          field,
          responses: [denied],
        });
      }
    }
  });

  test('an allow-listed type cannot smuggle in a restricted action', () => {
    registerMessageHandler();
    // `type` wins over `action`, so a restricted `type` is judged on its own.
    expect(dispatch({ type: 'hardReset', action: 'getProvider' })).toEqual([denied]);
  });
});
