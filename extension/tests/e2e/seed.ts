import { createWebDemoSeed } from '../../../demo/seed';
import { PRODUCT_TOUR_VERSION } from '../../src/features/product-tour/tour-types';

export const SEEDED_ADDRESS = 'demo.user@example.com';

/** Use the website demo's provider-backed state for native extension tests. */
export function demoSeedStorage(legacyDemo = false) {
  const now = Date.now();
  const address = SEEDED_ADDRESS;
  const expires = now + 86_400_000;
  const provider = legacyDemo ? 'demo' : 'guerrilla';
  const website = createWebDemoSeed('api.guerrillamail.com', 'en', { address, expires, provider });
  // Native tests set their own identity, OTP permissions and autofill preferences.
  const {
    identities: _identities,
    selectedIdentityId: _selectedIdentityId,
    otpOptInList: _otpOptInList,
    smartAutofillSettings: _smartAutofillSettings,
    ...storage
  } = website;
  return {
    ...storage,
    featureMode: { mode: 'extended' },
    stripsEdgeCollapsed: false,
    demoMode: legacyDemo,
    productTourCompleted: true,
    productTourVersion: PRODUCT_TOUR_VERSION,
    pendingProductTour: false,
    addresses: [
      {
        id: 'demo-inbox-1',
        address,
        provider,
        status: 'active',
        accountStatus: 'active',
        autoExtend: true,
        createdAt: now - 3_600_000,
        expiresAt: expires,
        ...(legacyDemo ? { sidToken: 'demo-token-1', token: 'demo-token-1' } : {}),
      },
    ],
    emailStorageAddressIndex: { 'demo-inbox-1': address },
    'storedEmailsByAddress_demo-inbox-1': [
      {
        id: 'demo-seed-1',
        from: 'security@github.com',
        from_name: 'GitHub',
        subject: 'Your verification code',
        body_plain: 'Your GitHub verification code is 482901.',
        body_html: '<p>Your GitHub verification code is 482901.</p>',
        received_at: now - 60_000,
        unread: true,
        otp: '482901',
        isOtp: true,
        original_inbox: address,
      },
    ],
    emailStorageMetadata: {
      'demo-inbox-1': {
        messageCount: 1,
        unreadCount: 1,
        latestReceivedAt: now - 60_000,
        latestOtpAt: now - 60_000,
        hasMagicLink: false,
        revision: 1,
      },
    },
    readEmails: {},
    activeAddressId: 'demo-inbox-1',
    selectedEmail: address,
  };
}
