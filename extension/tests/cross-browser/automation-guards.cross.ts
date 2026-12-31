/** Ported from the Playwright spec automation-site-guards-and-protection. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageTarget, TestExtensionHandle } from 'extkitjs';
import {
  type ActionScope,
  decodeRuleCollections,
} from '../../src/features/automation/action-format';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;
const dir = mkdtempSync(join(tmpdir(), 'automation-guards-'));

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  rmSync(dir, { recursive: true, force: true });
  await ext?.close();
});

const wait = { timeoutMs: 10_000 };
const narrow = { height: 680 };

async function eventually(read: () => Promise<unknown>, matcher: (value: unknown) => void) {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const value = await read();
    try {
      matcher(value);
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await Bun.sleep(100);
    }
  }
}

const rules = async (scope: ActionScope) => {
  const { automationRules_v1 } = await ext.storage.get('automationRules_v1');
  return (decodeRuleCollections(automationRules_v1)[scope] ?? []) as object[];
};

const role = (name: string, value: string | RegExp, within?: PageTarget): PageTarget => ({
  role: name,
  name: value,
  exact: typeof value === 'string',
  within,
});
const dialog: PageTarget = { role: 'dialog' };

test(`${BROWSER}: the Site rules list shows an action cap without hiding the saved privacy policy`, async () => {
  const updatedAt = Date.now();
  const page = await open(ext, 'popup.html?view=automation', {
    ...narrow,
    settings: {
      automationRules_v1: {
        siteRules: [
          {
            id: 'limited-example',
            name: 'Limited',
            domainPattern: 'limited.example.com',
            enabled: true,
            identityId: 'sample',
            autofill: 'off',
            updatedAt,
          },
        ],
      },
      automationRuleControls: [
        ['site:limited-example', { revision: updatedAt, until: null, reason: 'budget' }],
      ],
    },
  });
  await page.click({ role: 'tab', name: /^Site rules/ });
  await page.expect({ text: 'limited.example.com', exact: true }, wait).toBeVisible();
  await page
    .expect({ text: 'Stopped after reaching the automation action limit' }, wait)
    .toBeVisible();
  await page.expect({ text: /Site autofill Off/ }, wait).toBeVisible();
  await page.close();
});

test(`${BROWSER}: site action editor saves a nested host condition`, async () => {
  const page = await open(ext, 'popup.html?view=automation', narrow);
  await page.click({ role: 'tab', name: /^Site rules/ });
  await page.click(role('button', 'Add rule'));
  await page.fill({ role: 'textbox', name: 'Domain pattern', within: dialog }, 'example.com');
  await page.click({ role: 'combobox', name: 'OTP autofill', within: dialog });
  await page.click({ role: 'option', name: 'Disable for this site' });
  await page.check(role('checkbox', 'Only if', dialog));
  // ExtKitJS gives a <fieldset> no `group` role and `type=number` no `spinbutton` role.
  const guards: PageTarget = {
    css: 'fieldset',
    hasText: 'Action conditions',
    nth: 'first',
    within: dialog,
  };
  const value: PageTarget = { ...(role('textbox', 'Value', guards) as object), nth: 'last' };
  await page.fill(value, 'example.com');
  await page.click(role('button', 'Add condition group', guards));
  await page.click({ ...(role('combobox', 'Condition group', guards) as object), nth: 'last' });
  await page.click(role('option', 'Match none'));
  await page.fill(value, 'pay.example.com');
  await page.click(role('button', 'Add rule', dialog));
  await eventually(
    async () => (await rules('siteRules'))[0],
    (rule) =>
      expect(rule).toMatchObject({
        actionGuards: {
          otpAutofill: {
            if: {
              join: 'all',
              children: [
                { field: 'domain', text: 'example.com' },
                { join: 'none', children: [{ field: 'domain', text: 'pay.example.com' }] },
              ],
            },
          },
        },
      })
  );
  await page.close();
});

test(`${BROWSER}: a backup restores nested address guards disabled and lets the user enable the rule`, async () => {
  const page = await open(ext, 'app.html?openImportBackup=1', { width: 1200, height: 840 });
  const imported = role('dialog', 'Import backup');
  const addressRule = {
    tag: 'Restored receipts',
    color: '#123456',
    terms: 'demo.user',
    pinned: true,
    actionGuards: {
      pinned: {
        if: { join: 'all', children: ['demo.user', { join: 'none', children: ['blocked@'] }] },
      },
    },
  };
  const file = join(dir, 'rules.json');
  writeFileSync(
    file,
    JSON.stringify({
      version: '3.0',
      exportDate: new Date().toISOString(),
      data: { addressTagRules: [addressRule] },
    })
  );
  await page.setInputFiles({ css: 'input[type="file"]', hidden: true, within: imported }, file);
  await page.expect({ text: 'Address rules', exact: true, within: imported }, wait).toBeVisible();
  await page.click(role('button', 'Continue', imported));
  await page.click(role('button', 'Import', imported));
  const getRule = async () => (await rules('addressTagRules'))[0];
  await eventually(getRule, (rule) =>
    expect(rule).toMatchObject({ ...addressRule, enabled: false })
  );
  await page.goto('app.html?view=mailbox');
  await page.click('[data-sidebar-destination="organize"]');
  const editor = role('dialog', 'Organize');
  await page.click({ role: 'tab', name: /^Tags/, within: editor });
  await page.click(role('button', 'Add rule', editor));
  const enable = role('checkbox', 'Enable address rule', editor);
  await page.expect(enable, wait).not.toBeChecked();
  await page.click(role('combobox', 'Action to condition', editor));
  await page.click(role('option', 'Pin inbox'));
  await page
    .expect({ ...(role('textbox', 'Email address', editor) as object), nth: 'last' }, wait)
    .toHaveValue('blocked@');
  await page.check(enable);
  await page.click(role('button', 'Save', editor));
  await eventually(getRule, (rule) =>
    expect(rule).toMatchObject({ ...addressRule, enabled: true })
  );
  await page.close();
});

test(`${BROWSER}: the OTP-detected verification page and clipboard opt-in are stored at 360px`, async () => {
  const page = await open(ext, 'popup.html', narrow);
  await ext.storage.set({ automationActiveTab: 'mailbox' }, 'session');
  await page.goto('popup.html?view=automation');
  await page.click(role('button', 'Add rule'));
  await page.click(role('combobox', 'Trigger', dialog));
  await page.click(role('option', 'Verification code detected'));
  await page.fill({ role: 'textbox', name: 'Match text', within: dialog }, 'verification');
  await page.fill(
    { role: 'textbox', name: 'Open trusted verification URL', within: dialog },
    'https://shop.example.com/verify'
  );
  await page.check({ role: 'checkbox', name: /copy.*(otp|code)/i, within: dialog });
  await eventually(
    () => page.evaluate('document.documentElement.scrollWidth'),
    (width) => expect(width).toBe(360)
  );
  await page.click(role('button', 'Add rule', dialog));
  await eventually(
    () => rules('mailboxRules'),
    (saved) =>
      expect(saved).toMatchObject([
        {
          trigger: 'otp.detected',
          openVerificationSite: 'https://shop.example.com/verify',
          autoCopyOtp: true,
        },
      ])
  );
  await page.close();
});

test(`${BROWSER}: an address creation backup threshold is set from the Organize dialog`, async () => {
  const page = await open(ext, 'app.html?view=mailbox', {
    width: 1200,
    height: 840,
    settings: {
      mailboxTagCatalog: [{ tag: 'Maintenance', color: '#123456', createdAt: Date.now() }],
    },
  });
  await page.click('[data-sidebar-destination="organize"]');
  const editor = role('dialog', 'Organize');
  await page.click({ role: 'tab', name: /^Tags/, within: editor });
  await page.click(role('button', 'Add rule', editor));
  const every: PageTarget = {
    label: 'Back up after this many matching address creations',
    within: editor,
  };
  // The form is locked while saved rules load. ExtKitJS fills a field inside a disabled
  // <fieldset> anyway, so wait for the form itself.
  await page.expect({ css: 'fieldset[aria-busy="true"]' }, wait).toHaveCount(0);
  await page.fill(every, '5');
  await page.expect(every, wait).toHaveValue('5');
  await page.click(role('button', 'Save', editor));
  await eventually(
    () => rules('addressTagRules'),
    (saved) => expect(saved).toMatchObject([{ backupEvery: 5 }])
  );
  expect(
    (await ext.storage.get('automationAddressBackups_v1')).automationAddressBackups_v1
  ).toBeUndefined();
  await page.close();
});

test(`${BROWSER}: a recorded sender match window is saved at 360px`, async () => {
  const page = await open(ext, 'popup.html', narrow);
  await ext.storage.set({ automationActiveTab: 'mailbox' }, 'session');
  await page.goto('popup.html?view=automation');
  await page.click(role('button', 'Add rule'));
  await page.click(role('button', 'Add condition group', dialog));
  await page.click(role('button', 'Numeric condition', dialog));
  await page.click({ ...(role('button', 'Remove', dialog) as object), nth: 'first' });
  await page.click(role('combobox', 'Numeric condition', dialog));
  await page.click(role('option', 'Messages from this sender in the selected window'));
  await page.fill({ label: 'Sender match window in minutes', within: dialog }, '25');
  await page.check(role('checkbox', 'Count recorded rule matches only', dialog));
  await page.fill({ role: 'textbox', name: 'Label (optional)', within: dialog }, 'Repeat sender');
  await page.click(role('button', 'Add rule', dialog));
  await eventually(
    () => rules('mailboxRules'),
    (saved) =>
      expect(saved).toMatchObject([
        {
          conditionTree: {
            children: [{ field: 'senderMessagesHour', windowMinutes: 25, recordedMatches: true }],
          },
        },
      ])
  );
  await page.close();
});

test(`${BROWSER}: sender protection toggles from message details at 360px`, async () => {
  const page = await open(ext, 'popup.html?view=mailbox', narrow);
  await page.click({ text: 'Your verification code', exact: true, nth: 'first' });
  const action = role('button', 'Not spam');
  await page.expect(action, wait).toHaveAttribute('aria-pressed', 'false');
  await page.click(action);
  await page.expect(action, wait).toHaveAttribute('aria-pressed', 'true');
  await page.click(action);
  await page.expect(action, wait).toHaveAttribute('aria-pressed', 'false');
  await page.close();
});
