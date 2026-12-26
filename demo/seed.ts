/** Start with the provider-issued inbox and a sample autofill identity. */
export function createWebDemoSeed(
  host: string,
  language: string,
  {
    address,
    expires,
    provider,
    instanceId,
  }: { address: string; expires: number; provider: string; instanceId?: string }
): Record<string, unknown> {
  const now = Date.now();
  return {
    preferredLanguage: language,
    language,
    onboardingComplete: true,
    notificationsEnabled: false,
    soundEnabled: false,
    autoRefreshInterval: 0,
    selectedProvider: provider,
    selectedProviderInstance: instanceId,
    activeAddressId: 'demo-inbox-1',
    selectedEmail: address,
    addresses: [
      {
        id: 'demo-inbox-1',
        address,
        provider,
        accountStatus: 'active',
        createdAt: now,
        expiresAt: expires,
      },
    ],
    emailStorageAddressIndex: { 'demo-inbox-1': address },
    'storedEmailsByAddress_demo-inbox-1': [],
    emailStorageMetadata: {},
    selectedIdentityId: 'demo-identity',
    identities: [
      {
        id: 'demo-identity',
        name: 'Alex Morgan',
        firstNames: 'Alex',
        lastNames: 'Morgan',
        username: 'alex_morgan_demo',
        useRandomPassword: true,
        isDefault: true,
        country: 'US',
        createdAt: now,
      },
    ],
    loginInfo: [],
    otpOptInList: [host],
    smartAutofillSettings: {
      humanLikeFilling: false,
      humanLikeTiming: false,
      // The sample's Fill button shows one-click filling, without the review step.
      dryRunPreview: false,
      smartOtpAttach: true,
      localeAwareData: true,
      autoClickSubmitButtons: false,
    },
  };
}
