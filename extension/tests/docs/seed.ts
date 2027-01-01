/**
 * Demo content for the published screenshots only, on top of the shared demo seed, so that no view
 * is captured empty.
 */
export const RICH_SEED = {
  addresses: [
    {
      id: 'demo-inbox-1',
      address: 'demo.user@example.com',
      provider: 'demo',
      status: 'active',
      accountStatus: 'active',
      autoExtend: true,
      createdAt: Date.now() - 3600_000,
      expiresAt: Date.now() + 86400_000,
      sidToken: 'demo-token-1',
      token: 'demo-token-1',
      tags: [{ name: 'Shopping', color: '#7c4dff' }],
    },
    {
      id: 'demo-inbox-2',
      address: 'checkout.temp@example.com',
      provider: 'demo',
      status: 'active',
      accountStatus: 'active',
      autoExtend: false,
      createdAt: Date.now() - 7200_000,
      expiresAt: Date.now() + 3600_000,
      sidToken: 'demo-token-2',
      token: 'demo-token-2',
      tags: [{ name: 'Trials', color: '#0b8043' }],
    },
  ],
  emailStorageAddressIndex: {
    'demo-inbox-1': 'demo.user@example.com',
    'demo-inbox-2': 'checkout.temp@example.com',
  },
  'storedEmailsByAddress_demo-inbox-1': [
    {
      id: 'demo-seed-1',
      from: 'security@github.com',
      from_name: 'GitHub',
      subject: 'Your verification code',
      body_plain: 'Your GitHub verification code is 482901.',
      body_html: '<p>Your GitHub verification code is 482901.</p>',
      received_at: Date.now() - 60_000,
      unread: true,
      otp: '482901',
      isOtp: true,
      original_inbox: 'demo.user@example.com',
    },
    {
      id: 'demo-seed-2',
      from: 'hello@linear.app',
      from_name: 'Linear',
      subject: 'Sign in to Linear',
      body_plain: 'Click here to sign in: https://linear.app/magic/demo-token-abc',
      body_html:
        '<p>Click <a href="https://linear.app/magic/demo-token-abc">here</a> to sign in.</p>',
      received_at: Date.now() - 300_000,
      unread: true,
      hasMagicLink: true,
      magicLinks: [
        { url: 'https://linear.app/magic/demo-token-abc', label: 'Sign in', score: 0.9 },
      ],
      original_inbox: 'demo.user@example.com',
    },
    {
      id: 'demo-seed-3',
      from: 'receipts@store.example',
      from_name: 'Example Store',
      subject: 'Your order confirmation #4812',
      body_plain: 'Thanks for your order #4812. Total $24.00.',
      body_html: '<p>Thanks for your order <b>#4812</b>. Total $24.00.</p>',
      received_at: Date.now() - 900_000,
      unread: false,
      original_inbox: 'demo.user@example.com',
    },
  ],
  'storedEmailsByAddress_demo-inbox-2': [
    {
      id: 'demo-seed-4',
      from: 'noreply@shop.example',
      from_name: 'Shop',
      subject: 'Your 10% welcome code',
      body_plain: 'Welcome! Your code is WELCOME10.',
      body_html: '<p>Welcome! Your code is <b>WELCOME10</b>.</p>',
      received_at: Date.now() - 120_000,
      unread: true,
      original_inbox: 'checkout.temp@example.com',
    },
  ],
  emailStorageMetadata: {
    'demo-inbox-1': {
      messageCount: 3,
      unreadCount: 2,
      latestReceivedAt: Date.now() - 60_000,
      latestOtpAt: Date.now() - 60_000,
      hasMagicLink: true,
      revision: 2,
    },
    'demo-inbox-2': {
      messageCount: 1,
      unreadCount: 1,
      latestReceivedAt: Date.now() - 120_000,
      latestOtpAt: 0,
      hasMagicLink: false,
      revision: 1,
    },
  },
  readEmails: {},
  activeAddressId: 'demo-inbox-1',
  selectedEmail: 'demo.user@example.com',
  identities: [
    {
      id: 'demo-identity-1',
      name: 'Alex Rivera',
      firstNames: 'Alex',
      lastNames: 'Rivera',
      username: 'alex.rivera92',
      useRandomPassword: true,
      phone: '+1 555-0142',
      preferredEmail: '__random_active__',
      country: 'US',
      city: 'Austin',
      isDefault: true,
      createdAt: Date.now() - 7 * 86400_000,
    },
    {
      id: 'demo-identity-2',
      name: 'Sam Chen',
      firstNames: 'Sam',
      lastNames: 'Chen',
      username: 'sam.chen',
      useRandomPassword: false,
      customPassword: 'DemoPass!234',
      phone: '+1 555-0188',
      preferredEmail: 'demo.user@example.com',
      country: 'US',
      city: 'Seattle',
      isDefault: false,
      createdAt: Date.now() - 2 * 86400_000,
    },
  ],
  selectedIdentityId: 'demo-identity-1',
  loginInfo: [
    {
      id: 'demo-login-1',
      domain: 'github.com',
      timestamp: Date.now() - 86400_000,
      email: 'demo.user@example.com',
      username: 'alex.rivera92',
      password: 'DemoPass!234',
      website: 'https://github.com/signup',
      filledFields: ['email', 'password', 'username'],
      verified: true,
      verifiedAt: Date.now() - 86000_000,
    },
    {
      id: 'demo-login-2',
      domain: 'linear.app',
      timestamp: Date.now() - 3600_000,
      email: 'checkout.temp@example.com',
      username: 'sam.chen',
      password: 'DemoPass!567',
      website: 'https://linear.app/signup',
      filledFields: ['email', 'password'],
      verified: false,
    },
  ],
  activityEvents: [
    {
      id: 'demo-act-1',
      type: 'address_created',
      timestamp: Date.now() - 3600_000,
      data: { address: 'demo.user@example.com' },
    },
    {
      id: 'demo-act-2',
      type: 'email_received',
      timestamp: Date.now() - 300_000,
      data: {
        address: 'demo.user@example.com',
        sender: 'Linear',
        subject: 'Sign in to Linear',
      },
    },
    {
      id: 'demo-act-3',
      type: 'otp_detected',
      timestamp: Date.now() - 60_000,
      data: {
        address: 'demo.user@example.com',
        sender: 'GitHub',
        otp: '482901',
      },
    },
    {
      id: 'demo-act-4',
      type: 'auto_fill',
      timestamp: Date.now() - 30_000,
      data: { website: 'github.com', address: 'demo.user@example.com' },
    },
  ],
  // NOTE: catalog entries use `tag` (not `name`) - see CatalogTag in
  // OrganizeView.svelte. A `{name,…}` entry leaves `c.tag` undefined and the
  // tag-group render crashes the app into the error boundary.
  mailboxTagCatalog: [
    { tag: 'Shopping', color: '#7c4dff' },
    { tag: 'Trials', color: '#0b8043' },
  ],
  // The screenshot inboxes use stored mail and the production shell.
  demoMode: false,
  // ActivityView counters come from the `analytics` record via getAnalytics -
  // without it the Activity shot is all zeros despite the seeded events above.
  analytics: {
    createdAt: Date.now() - 7 * 86400_000,
    accountsCreated: 2,
    emailsReceived: 4,
    otpsDetected: 1,
    notificationsSent: 3,
    extensionOpens: 12,
    emailsRead: 3,
    pageVisits: { mailbox: 9, addresses: 4, autofill: 3 },
    // Non-empty timings so the Activity Performance section captures with
    // charts instead of an empty state.
    performance: {
      emailFetchTimes: [180, 240, 210, 260],
      providerLatency: { demo: [320, 290, 310] },
      uiRenderTimes: [18, 22, 16, 20],
    },
  },
  // One mailbox rule so the Automation hub (default Mailbox tab) captures with
  // content instead of an empty state. Shape = MailboxRule (mailbox-rules.ts).
  mailboxRules: [
    {
      id: 'demo-rule-1',
      name: 'Silence store promos',
      enabled: true,
      field: 'sender',
      contains: 'store.example',
      silenceNotifications: true,
      createdAt: Date.now() - 2 * 86400_000,
      updatedAt: Date.now() - 2 * 86400_000,
    },
  ],
  // Label catalog + one saved search so the Organize Labels/Filters tabs
  // capture with content. Shapes: EmailLabelDef / SavedSearchFilter.
  emailLabelCatalog: [
    { name: 'Receipts', color: '#0b8043' },
    { name: 'Security', color: '#d32f2f' },
  ],
  savedSearchFilters: [
    {
      id: 'demo-filter-1',
      name: 'OTP only',
      searchQuery: '',
      hasOTP: true,
      senderDomain: '',
      selectedSenders: [],
      dateFrom: '',
      dateTo: '',
      createdAt: Date.now() - 86400_000,
    },
  ],
  // One site rule so the Automation Site rules tab captures with content.
  // Shape = SiteRule (features/intelligence/site-rules.ts).
  siteRules: [
    {
      id: 'demo-site-1',
      name: 'GitHub uses Alex Rivera',
      enabled: true,
      domainPattern: 'github.com',
      identityId: 'demo-identity-1',
      createdAt: Date.now() - 86400_000,
      updatedAt: Date.now() - 86400_000,
    },
  ],
};
