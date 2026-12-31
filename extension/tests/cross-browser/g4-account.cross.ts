/** Ported from the Playwright spec account-workspace. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { demoSeedStorage } from '../e2e/seed';
import { button, equals, kit, pressOn, until, WAIT } from './g4-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(120_000);

let ext: TestExtensionHandle;
const { stored } = kit(() => ext);
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const ws = en.accountWorkspace;
const DIALOG = '[role="dialog"]';
const WORKSPACE = '[role="dialog"]:has([data-account-workspace])';
const WORKFLOWS = '[data-account-workflows]';
const named = (name: string) => ({ role: 'dialog', name, exact: true });
const option = (name: string): PageTarget => ({ role: 'option', name, exact: true });
const combo = (name: string, within: PageTarget): PageTarget => ({
  role: 'combobox',
  name,
  exact: true,
  within,
});

function account(extra: object = {}) {
  const [address] = demoSeedStorage().addresses;
  return {
    preferredLanguage: 'en',
    addresses: [
      address,
      {
        ...address,
        id: 'replacement',
        address: 'replacement@example.com',
        expiresAt: 0,
        accountStatus: 'active',
      },
    ],
    emailStorageAddressIndex: {
      'demo-inbox-1': 'demo.user@example.com',
      replacement: 'replacement@example.com',
    },
    loginInfo: [
      {
        id: 'account-login',
        domain: 'shop.example',
        email: 'demo.user@example.com',
        addressId: 'demo-inbox-1',
        identityId: 'account-identity',
        signupStatus: 'submitted',
        emailVerificationStatus: 'pending',
        timestamp: Date.now(),
        password: '',
      },
    ],
    identities: [
      {
        id: 'account-identity',
        name: 'Account Test',
        firstNames: 'Account',
        lastNames: 'Test',
        useRandomPassword: true,
        isDefault: false,
        createdAt: Date.now(),
        preferredEmail: 'demo.user@example.com',
      },
    ],
    accountWorkspace_v1: { version: 1, changes: [], workflows: [], notes: {} },
    'storedEmailsByAddress_demo-inbox-1': [
      {
        id: 'receipt',
        from: 'billing@shop.example',
        subject: 'Your order receipt',
        received_at: Math.floor(Date.now() / 1000),
        body_plain: 'Grand total: $42.50\nOrder #: AB-123\nDelivery date: Friday',
        original_inbox: 'demo.user@example.com',
        attachments: [{ filename: 'receipt.pdf', mimeType: 'application/pdf' }],
      },
    ],
    ...extra,
  };
}

async function workspace(page: TestExtensionPage) {
  await page.goto('popup.html?view=autofill');
  await page.click({ role: 'tab', name: /^Sites/ }, WAIT);
  await page.click(
    { role: 'button', name: /shop\.example/, within: '[data-sites-view]', nth: 0 },
    WAIT
  );
  await page.click(button(ws.title), WAIT);
  await page.expect(WORKSPACE, WAIT).toBeVisible();
}

test(`${BROWSER}: an account workflow resumes after reopening the surface`, async () => {
  const page = await open(ext, 'popup.html', {
    height: 640,
    settings: account({
      accountWorkspace_v1: {
        version: 1,
        changes: [],
        notes: {},
        workflows: [
          {
            id: 'resume-playbook',
            name: 'Resume after reload',
            domain: 'shop.example',
            identityId: 'account-identity',
            provider: '',
            steps: ['select_identity', 'confirm_change'],
            updatedAt: Date.now(),
          },
        ],
      },
    }),
  });
  const run = named('Resume after reload');
  const step = { css: '[aria-current="step"]', within: run };
  const start = async (label: string) => {
    await page.goto('popup.html?view=automation');
    await page.click(button(ws.workflows), WAIT);
    await page.click(button(label, WORKFLOWS), WAIT);
  };
  await start(ws.run);
  await page.click(button(ws.selectIdentity, run), WAIT);
  await page.expect(step, WAIT).toContainText(ws.confirmChangeStep);
  await start(ws.workflowResume);
  await page.expect(step, WAIT).toContainText(ws.confirmChangeStep);
  await page.expect(button(ws.confirmChangeStep, run)).toBeDisabled();
  await page.close();
});

test(`${BROWSER}: account recovery and email change keep the original until confirmed`, async () => {
  const page = await open(ext, 'popup.html', { height: 640, settings: account() });
  await workspace(page);
  await page
    .expect(
      { text: en.savedLoginInfo.emailVerificationPending, exact: true, within: WORKSPACE },
      WAIT
    )
    .toBeVisible();
  await page.expect({ text: ws.recoveryHint, within: WORKSPACE }).toBeVisible();
  await page.click(combo(en.nav.credentials, WORKSPACE));
  await page.click(option('demo.user@example.com'), WAIT);
  await page.click(combo(ws.replacement, WORKSPACE));
  await page.click(option('replacement@example.com'), WAIT);
  await page.click({ role: 'button', name: ws.prepareChange, within: WORKSPACE });
  await equals(
    async () => (await stored<{ changes: unknown[] }>('accountWorkspace_v1')).changes.length,
    1
  );
  const login = async () =>
    (await stored<{ email: string; previousEmails?: string[] }[]>('loginInfo'))[0];
  expect((await login()).email).toBe('demo.user@example.com');
  const confirm = button(en.common.confirm, WORKSPACE);
  await page.expect(confirm).toBeDisabled();
  await page.check({ label: ws.attestChange, within: WORKSPACE });
  await page.click(confirm);
  await page.click(
    button(en.common.confirm, { css: DIALOG, hasText: ws.confirmChange, nth: -1 }),
    WAIT
  );
  await equals(async () => (await login()).email, 'replacement@example.com');
  expect((await login()).previousEmails).toEqual(['demo.user@example.com']);
  await page.keyboard.press('Escape');
  await page.expect('[data-account-workspace]', WAIT).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: message facts can be edited, kept and reset to the source`, async () => {
  const seed = account();
  const [message] = seed['storedEmailsByAddress_demo-inbox-1'];
  const route = await ext.route('https://analysis-tracker.invalid/*', { body: '' });
  const page = await open(ext, 'popup.html', {
    height: 640,
    settings: {
      ...seed,
      showImages: false,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          ...message,
          body_plain: '',
          body_html: `<p>Grand total: $42.50</p><p>Order #: AB-123</p><p>Delivery date: Friday</p><img src="https://analysis-tracker.invalid/image"><p style='background:image-set("https://analysis-tracker.invalid/css" 1x)'>Details</p><table background="https://analysis-tracker.invalid/background"><tr><td>Receipt</td></tr></table>`,
        },
      ],
    },
  });
  await page.goto('popup.html?view=mailbox');
  await pressOn(page, '#email-button-receipt [data-row-primary]', 'Enter');
  const facts = '[data-message-facts]';
  await page.expect(facts, WAIT).toContainText('$42.50');
  await page.expect(facts).toContainText('AB-123');
  const edit = button(en.common.edit, facts);
  await pressOn(page, edit, 'Enter');
  const editor = named(ws.facts);
  await page.fill({ label: ws.total, exact: true, within: editor }, '$24.00', WAIT);
  await pressOn(page, button(en.common.save, editor), 'Enter');
  await page.expect(facts, WAIT).toContainText('$24.00');
  await page.expect(facts).toContainText('Grand total: $42.50');
  await page.click(edit);
  await page.click(button(en.common.reset, editor), WAIT);
  await page.expect(facts, WAIT).toContainText('Receipt total: $42.50');
  expect(route.requests).toEqual([]);
  await equals(() => stored('messageFacts_v1'), {});
  route.unroute();
  await page.close();
});

test(`${BROWSER}: the workflow editor works by keyboard and runs only the chosen step`, async () => {
  const page = await open(ext, 'popup.html', { width: 420, height: 820, settings: account() });
  await page.goto('sidepanel.html?view=automation');
  await pressOn(page, button(ws.workflows), 'Enter');
  const workflows = named(ws.workflows);
  await page.expect(WORKFLOWS, WAIT).toBeVisible();
  await page
    .expect({ role: 'heading', name: ws.workflows, exact: true, within: workflows })
    .toHaveCount(1);
  await pressOn(page, button(en.common.add, WORKFLOWS), 'Enter');
  const editor: PageTarget = { ...workflows, nth: -1 };
  await page.fill(
    { label: en.savedLoginInfo.name, exact: true, within: editor },
    'Select my account identity',
    WAIT
  );
  await page.fill(
    { role: 'textbox', name: en.savedLoginInfo.website, exact: true, within: editor },
    'https://shop.example/signup'
  );
  const identity = combo(en.savedLoginInfo.identity, editor);
  await pressOn(page, identity, 'Space');
  await page.expect(option('Account Test'), WAIT).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.expect(identity, WAIT).toHaveText(/Account Test/);
  for (const label of [ws.openSite, ws.prepareInbox, ws.reviewAutofill])
    await page.check({ role: 'checkbox', name: label, exact: true, within: editor }, false);
  await pressOn(page, button(en.common.save, editor), 'Enter');
  await page.expect(WORKFLOWS, WAIT).toContainText('Select my account identity');
  expect(await stored('selectedIdentityId')).not.toBe('account-identity');
  await pressOn(page, { role: 'button', name: ws.run, within: WORKFLOWS }, 'Enter');
  const run = named('Select my account identity');
  await pressOn(page, button(ws.selectIdentity, run), 'Enter');
  await page.expect({ role: 'status', within: run }, WAIT).toHaveText(ws.workflowDone);
  await pressOn(page, button(en.common.done, run), 'Enter');
  await page.expect(run, WAIT).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.expect(DIALOG, WAIT).toHaveCount(0);
  await page.keyboard.press('Control+k');
  const palette = named(en.commandPalette.title);
  const search = { css: 'input', within: palette };
  await page.fill(search, 'Select my account identity', WAIT);
  await page
    .expect({ role: 'button', name: /Select my account identity/, within: palette }, WAIT)
    .toBeVisible();
  await page
    .expect({ css: '[aria-live="polite"]', within: palette })
    .toContainText('Select my account identity');
  await pressOn(page, search, 'Enter');
  await page.expect(run, WAIT).toBeVisible();
  await equals(() => stored('selectedIdentityId'), 'account-identity');
  expect(await stored('addresses')).toHaveLength(2);
  await page.close();
});

test(`${BROWSER}: notes and an encrypted account archive round-trip through the UI`, async () => {
  const page = await open(ext, 'popup.html', { width: 420, height: 820, settings: account() });
  await workspace(page);
  const heading = (name: string) => ({ role: 'heading', name, exact: true, within: WORKSPACE });
  await page.expect(heading(ws.notes)).toHaveCount(1);
  const field = (label: string, within: PageTarget = WORKSPACE): PageTarget => ({
    label,
    exact: true,
    within,
  });
  await page.expect('#account-note', WAIT).toBeEnabled();
  await page.fill(field(ws.notes), 'Keep my original receipt.');
  await page.click(button(en.common.save, WORKSPACE));
  const note = await until(
    async () =>
      (await stored<{ notes: Record<string, string> }>('accountWorkspace_v1')).notes[
        'shop.example'
      ] || '',
    (value) => value !== ''
  );
  expect(note).toMatch(/^_enc_:/);
  const password = 'This account archive password';
  await page.fill(field(ws.password), password);
  await page.fill(field(ws.confirmPassword), password);
  // Firefox asks "Save as", which no test can answer; the same download is made without asking.
  if (BROWSER === 'firefox')
    await page.evaluate(`(() => {
      const save = browser.downloads.download.bind(browser.downloads);
      browser.downloads.download = (options) => save({ ...options, saveAs: false });
    })()`);
  const download = await ext.waitForDownload(
    () => page.click(button(ws.archive, WORKSPACE), { real: true }),
    { timeoutMs: 30_000 }
  );
  const content = await readFile(download.path, 'utf8');
  expect(content).not.toContain('Keep my original receipt.');
  expect(JSON.parse(content).kdf.algorithm).toBe('argon2id');
  await page.expect('#account-note', WAIT).toBeEnabled();
  await page.keyboard.press('Escape');
  await page.expect('[data-account-workspace]', WAIT).toHaveCount(0);
  await ext.storage.set({
    loginInfo: [],
    identities: [],
    siteProfiles: {},
    siteRules: [],
    accountWorkspace_v1: { version: 1, changes: [], workflows: [], notes: {} },
  });
  await page.click(button(ws.openArchive, '[data-sites-view]'), WAIT);
  const archive = named(ws.openArchive);
  await page.expect(archive, WAIT).toBeVisible();
  await page
    .expect({ role: 'heading', name: ws.openArchive, exact: true, within: archive })
    .toHaveCount(1);
  await page.setInputFiles('#account-archive-file', download.path);
  await page.fill(field(ws.password, archive), password);
  await page.click(button(ws.openArchive, archive));
  const index = '[data-account-archive-index]';
  await page.expect(index, { timeoutMs: 30_000 }).toContainText('Keep my original receipt.');
  await page.expect(index).toContainText('Your order receipt');
  await page.close();
});

test(`${BROWSER}: address dependencies are shown and cancel deletes nothing`, async () => {
  const page = await open(ext, 'popup.html', { height: 640, settings: account() });
  await page.goto('popup.html?view=addresses');
  const row = '[data-address="demo.user@example.com"]';
  await page.expect(row, WAIT).toBeVisible();
  await page.expect({ css: `${row} button button, ${row} button [role="button"]` }).toHaveCount(0);
  await pressOn(page, `${row} [data-row-primary]`, 'Enter');
  await page.click(button(ws.dependencies), WAIT);
  const report = named(ws.dependencies);
  const list = { css: '[data-address-dependencies]', within: report };
  await page.expect(list, WAIT).toContainText('shop.example');
  await page.expect(report).toContainText('Account Test');
  await page.keyboard.press('Escape');
  await page.expect(report, WAIT).toHaveCount(0);
  await page.click(button(en.addressView.deleteMailbox), WAIT);
  await page
    .expect({ css: '[data-address-dependencies]', within: DIALOG }, WAIT)
    .toContainText('shop.example');
  await page.click(button(en.common.cancel, DIALOG));
  await page.expect(DIALOG, WAIT).toHaveCount(0);
  expect(await stored('addresses')).toHaveLength(2);
  await page.close();
});
