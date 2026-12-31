/** Ported from automation-scoped-rules-and-sites. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { decodeRuleCollections } from '../../src/features/automation/action-format';
import { match, open, still, stored, T, tap, test_, until } from './g6-kit';
import { launch } from './launch';

setDefaultTimeout(120_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

type Rule = Record<string, unknown>;
const rules = async (scope: 'siteRules' | 'mailboxRules' | 'addressTagRules') =>
  (decodeRuleCollections(await stored(ext, 'automationRules_v1'))[scope] ?? []) as Rule[];
const DIALOG = { role: 'dialog' };
const named = (name: string) => ({ role: 'dialog', name, exact: true });
const button = (name: string | RegExp, within: unknown = undefined) =>
  ({ role: 'button', name, exact: true, within }) as never;
const textbox = (name: string, within: unknown) =>
  ({ role: 'textbox', name, exact: true, within }) as never;
const combo = (name: string, within: unknown) =>
  ({ role: 'combobox', name, exact: true, within }) as never;
const option = (name: string) => ({ role: 'option', name, exact: true });
const tab = (start: string, within?: unknown) =>
  ({ role: 'tab', name: new RegExp(`^${start}`), within }) as never;
/** A click once the dialog or menu has stopped moving. */
async function press(page: TestExtensionPage, target: never | object | string) {
  await still(page);
  await page.click(target as never, T);
}
async function pick(page: TestExtensionPage, box: never, choice: string) {
  await press(page, box);
  await press(page, option(choice));
}
const bodyHas = (page: TestExtensionPage, text: string) =>
  until(
    () => page.evaluate<boolean>(`document.body.innerText.includes(${JSON.stringify(text)})`),
    text
  );

test(test_('a label card creates a multi-term rule that runs from the keyboard'), async () => {
  const page = await open(ext, 'app.html?view=mailbox', { width: 1200, height: 840 });
  await press(page, '[data-sidebar-destination="organize"]');
  const organize = named('Organize');
  await press(page, tab('Labels', organize));
  await press(page, button('New label', organize));
  await page.fill({ css: '[placeholder="New label name"]', within: organize }, 'Automation test');
  await press(page, button('Save', organize));
  const card = { css: 'article', hasText: 'Automation test', within: organize };
  await press(page, button('Add rule', card));
  await page.fill(textbox('Match any term (comma-separated)', organize), 'GitHub, billing');
  await press(page, button('Save', organize));
  await page.expect(card, T).toBeVisible();
  await press(page, button('Close', organize));
  await page.expect(DIALOG, T).toHaveCount(0);
  await press(page, '[data-sidebar-destination="automation"]');
  const automation = named('Automation');
  await press(page, tab('Mailbox rules', automation));
  const row = '[role="dialog"] [aria-keyshortcuts="Space R"]';
  await page.expect({ css: row, hasText: 'GitHub, billing' }, T).toBeVisible();
  await page.evaluate(
    `[...document.querySelectorAll('${row}')].find((n) => n.textContent.includes('GitHub, billing')).focus()`
  );
  await page.keyboard.press('r');
  await bodyHas(page, 'Your verification code · demo.user@example.com');
  await press(page, button('Apply', automation));
  await page
    .expect({ css: '[role="status"]', hasText: 'Rule applied to stored mail' }, T)
    .toHaveCount(1);
  await match(
    async () =>
      (await stored<Record<string, string[]>>(ext, 'emailLabels'))?.[
        'demo.user@example.com_demo-seed-1'
      ],
    ['Automation test']
  );
  await page.close();
});

// The page's clipboard and share sheet are replaced so the test sees what they are given.
const FAKES = `(() => {
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  Object.defineProperty(navigator, 'share', { configurable: true, value: ({ text }) => {
    document.body.dataset.sharedAddress = text;
    document.body.dataset.shareActivation = String(navigator.userActivation.isActive);
    return Promise.resolve();
  } });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    readText: async () => document.body.dataset.copiedAddress || '',
    writeText: async (text) => { document.body.dataset.copiedAddress = text; },
  } });
})()`;

for (const reviewAction of ['copy', 'share'] as const) {
  test(
    test_(`an address rule saves an encrypted note, tags, and reviews ${reviewAction}`),
    async () => {
      const actionName = reviewAction === 'share' ? 'Share address' : 'Copy email address';
      const attribute = reviewAction === 'share' ? 'data-shared-address' : 'data-copied-address';
      await ext.addInitScript(FAKES);
      try {
        const page = await open(ext, 'app.html?view=mailbox', {
          width: 1200,
          height: 840,
          settings: {
            mailboxTagCatalog: [{ tag: 'Scheduled work', color: '#123456', createdAt: Date.now() }],
          },
        });
        await press(page, '[data-sidebar-destination="organize"]');
        const dialog = named('Organize');
        await press(page, tab('Tags', dialog));
        await press(page, button('Add rule', dialog));
        await page.fill(textbox('Match any term (comma-separated)', dialog), 'alerts, demo.user');
        await page.fill(textbox('Set inbox nickname', dialog), 'Work inbox');
        await page.fill(textbox('Inbox note', dialog), 'Keep for receipts');
        await pick(page, combo('Action for review', dialog), actionName);
        await press(page, button('Test rule', dialog));
        await page
          .expect(
            { text: `${actionName} · Requires your approval`, exact: true, within: dialog },
            T
          )
          .toBeVisible();
        expect(await rules('addressTagRules')).toEqual([]);
        await press(page, button('Save', dialog));
        await match(
          () => rules('addressTagRules'),
          [
            {
              tag: 'Scheduled work',
              color: '#123456',
              terms: 'alerts, demo.user',
              trigger: 'address.created',
              nickname: 'Work inbox',
              noteCipher: expect.stringMatching(/^_enc_:/),
              reviewAction,
            },
          ],
          true
        );
        await match(
          async () =>
            (await stored<{ address: string; nickname?: string }[]>(ext, 'addresses')).find(
              (a) => a.address === 'demo.user@example.com'
            )?.nickname,
          'Work inbox'
        );
        await page.setViewportSize(360, 640);
        await page.goto('popup.html?view=mailbox');
        await page
          .expect({ role: 'button', name: 'Show emails labeled @Scheduled work', nth: 'first' }, T)
          .toBeVisible();
        await page.goto('popup.html?view=addresses');
        await press(page, button('Inbox note'));
        const note = named('Inbox note');
        await page.expect({ text: 'Keep for receipts', within: note }, T).toBeVisible();
        await page.keyboard.press('Escape');
        await page.expect(note, T).toBeHidden();
        await press(page, button(`Review: ${actionName}`));
        await press(page, button('Confirm'));
        expect(await page.evaluate<boolean>(`document.body.hasAttribute('${attribute}')`)).toBe(
          false
        );
        await still(page);
        // The share sheet needs the user's own click.
        await tap(page, button(actionName, named(actionName)));
        await match(
          () => page.evaluate(`document.body.getAttribute('${attribute}')`),
          'demo.user@example.com'
        );
        if (reviewAction === 'share')
          expect(await page.evaluate<string>('document.body.dataset.shareActivation')).toBe('true');
        await page.close();
      } finally {
        await ext.clearInitScripts();
      }
    }
  );
}

test(test_('a message starts a scoped rule with a detected type and an exception'), async () => {
  const page = await open(ext, 'popup.html?view=mailbox', { height: 680 });
  await page.expect({ role: 'button', name: /^First contact / }, T).toBeVisible();
  await press(page, { text: 'Your verification code', exact: true });
  await press(page, { role: 'button', name: 'Create rule from this email' });
  await page.expect(textbox('Match text', DIALOG), T).toHaveValue('security@github.com');
  await page.expect(textbox('Recipients (optional)', DIALOG)).toHaveValue('demo.user@example.com');
  await pick(page, combo('Message type', DIALOG), 'One-time code');
  await press(page, button('Add exception', DIALOG));
  await pick(page, combo('Comparison', DIALOG), 'Regular expression');
  await page.fill(textbox('Must not contain', DIALOG), '^Receipt\\b');
  await page.fill(textbox('Label (optional)', DIALOG), 'GitHub verification');
  await press(page, { role: 'checkbox', name: 'Continue to lower rules', within: DIALOG });
  await press(page, button('Add rule', DIALOG));
  await match(
    () => rules('mailboxRules'),
    expect.arrayContaining([
      expect.objectContaining({
        contains: 'security@github.com',
        recipientAllowlist: ['demo.user@example.com'],
        messageType: 'otp',
        label: 'GitHub verification',
        continueMatching: true,
        conditions: [{ field: 'subject', operator: 'regex', text: '^Receipt\\b', exclude: true }],
      }),
    ])
  );
  await page.close();
});

test(
  test_('provider switching shows the target and changes the default only after review'),
  async () => {
    const page = await open(ext, 'app.html?view=mailbox', {
      width: 1200,
      height: 840,
      settings: {
        selectedProvider: 'guerrilla',
        mailboxTagCatalog: [{ tag: 'Fallback', color: '#123456', createdAt: Date.now() }],
      },
    });
    const demo = async () =>
      (await stored<{ address: string; provider: string }[]>(ext, 'addresses')).find(
        (a) => a.address === 'demo.user@example.com'
      );
    const original = (await demo())?.provider;
    await press(page, '[data-sidebar-destination="organize"]');
    const dialog = named('Organize');
    await press(page, tab('Tags', dialog));
    await press(page, button('Add rule', dialog));
    await page.fill(textbox('Match any term (comma-separated)', dialog), 'demo.user');
    await pick(page, combo('Action for review', dialog), 'Switch default provider');
    await page.expect(button('Save', dialog), T).toBeDisabled();
    await pick(page, combo('Fallback provider', dialog), 'Burner.kiwi');
    await press(page, button('Save', dialog));
    await match(async () => (await rules('addressTagRules'))[0]?.reviewProvider, 'burner');
    await page.setViewportSize(360, 640);
    await page.goto('popup.html?view=addresses');
    await press(page, { role: 'button', name: 'Review: Switch default provider' });
    await bodyHas(page, 'Use Burner.kiwi for new addresses?');
    expect(await stored(ext, 'selectedProvider')).toBe('guerrilla');
    await press(page, button('Confirm'));
    await match(() => stored(ext, 'selectedProvider'), 'burner');
    expect((await demo())?.provider).toBe(original as string);
    await page.close();
  }
);

async function siteEditor(settings: object = {}) {
  const page = await open(ext, 'popup.html?view=automation', { height: 680, settings });
  await press(page, tab('Site rules'));
  await press(page, button('Add rule'));
  await page.expect(textbox('Domain pattern', DIALOG), T).toBeVisible();
  return page;
}
const workflows = (workflow: object) => ({
  accountWorkspace_v1: {
    version: 1,
    changes: [],
    notes: {},
    workflows: [{ identityId: '', provider: '', steps: ['open_site'], updatedAt: 1, ...workflow }],
  },
});

test(test_('a site-only identity override saves from the narrow popup'), async () => {
  const page = await siteEditor();
  await page.fill(textbox('Domain pattern', DIALOG), 'profile.example.com');
  await press(page, { text: 'Site identity overrides', exact: true, within: DIALOG });
  await page.fill(textbox('First Names', DIALOG), 'Example');
  await page.fill(textbox('Active from (UTC)', DIALOG), '08:00');
  await page.fill(textbox('Active until (UTC)', DIALOG), '18:00');
  await pick(page, combo('Run once per', DIALOG), 'Once per site per UTC day');
  await page.fill(textbox('Website to test', DIALOG), 'profile.example.com');
  await press(page, button('Test rule', DIALOG));
  await until(
    () =>
      page.evaluate<boolean>(
        '[...document.querySelectorAll(\'[role="dialog"] li\')].some((n) => /Site identity overrides.*Example/s.test(n.textContent))'
      ),
    'the override preview'
  );
  await press(page, button('Add rule', DIALOG));
  await match(
    () => rules('siteRules'),
    [
      {
        domainPattern: 'profile.example.com',
        identityOverrides: { firstNames: 'Example' },
        executionTiming: {
          activeWindow: { from: '08:00', until: '18:00' },
          onceScope: 'target-day',
        },
      },
    ],
    true
  );
  await page.close();
});

test(test_('a delayed workflow review saves for a wildcard site at 360px'), async () => {
  const page = await siteEditor(
    workflows({
      id: 'production-login',
      name: 'Production login',
      domain: 'console.aws.amazon.com',
    })
  );
  await page.fill(textbox('Domain pattern', DIALOG), '*.aws.amazon.com');
  await pick(page, combo('Queue a workflow for review', DIALOG), 'Production login');
  await page.fill({ label: 'Delay in minutes', within: DIALOG }, '5');
  await press(page, button('Add rule', DIALOG));
  await match(
    () => rules('siteRules'),
    [
      {
        domainPattern: '*.aws.amazon.com',
        workflowId: 'production-login',
        executionTiming: { delayMinutes: 5 },
      },
    ],
    true
  );
  await page.close();
});

test(test_('site preferences save without an identity or provider'), async () => {
  const page = await siteEditor();
  await page.fill(textbox('Domain pattern', DIALOG), 'shop.example.com');
  await pick(page, combo('Autofill blocklist', DIALOG), 'Block the visited website');
  await pick(page, combo('Site autofill', DIALOG), 'Off');
  await pick(page, combo('OTP autofill', DIALOG), 'Disable for this site');
  await pick(page, combo('Address reuse', DIALOG), 'Prefer a new address');
  await press(page, button('Add rule', DIALOG));
  await match(
    () => rules('siteRules'),
    expect.arrayContaining([
      expect.objectContaining({
        domainPattern: 'shop.example.com',
        enabled: true,
        identityId: null,
        providerId: null,
        otpAutofill: 'off',
        addressReuse: 'generate',
        autofill: 'off',
        blocklist: 'add',
      }),
    ])
  );
  await page.close();
});

test(
  test_('a site rule picks a playbook trigger and shows its queued review at 360px'),
  async () => {
    const host = 'shop.example.com';
    const workflowId = 'site-review-playbook';
    const revision = Date.now();
    const page = await siteEditor(
      workflows({ id: workflowId, domain: host, name: 'Review shop signup', updatedAt: revision })
    );
    await page.fill(textbox('Domain pattern', DIALOG), host);
    await pick(page, combo('Queue a workflow for review', DIALOG), 'Review shop signup');
    await pick(page, combo('Trigger', DIALOG), 'Website autofill completed');
    await pick(page, combo('OTP autofill', DIALOG), 'Disable OTP fill on checkout');
    await press(page, button('Add rule', DIALOG));
    await match(
      () => rules('siteRules'),
      [
        {
          domainPattern: host,
          workflowId,
          workflowTrigger: 'autofill.completed',
          otpAutofill: 'off-checkout',
        },
      ],
      true
    );
    await page.expect(DIALOG, T).toBeHidden();
    const [rule] = await rules('siteRules');
    await ext.storage.set({
      automationWorkflowReviews: [
        {
          id: 'site-review',
          workflowId,
          ruleId: rule?.id,
          ruleUpdatedAt: rule?.updatedAt,
          addressId: '',
          emailId: '',
          time: Date.now(),
          site: { host, workflowRevision: revision },
        },
      ],
    });
    await page.expect({ text: 'Review shop signup', exact: true }, T).toBeVisible();
    await match(() => page.evaluate('document.documentElement.scrollWidth'), 360);
    await press(page, button('Review workflow'));
    await page
      .expect({ css: '[aria-current="step"]', within: named('Review shop signup') }, T)
      .toContainText('Open website');
    await page.close();
  }
);
