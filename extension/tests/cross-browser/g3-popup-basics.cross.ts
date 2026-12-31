/** Ported from the Playwright spec extension. */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { DEMO_FIXTURE_ORIGIN } from '../e2e/demo-origin';
import { click, press, retry, run, start, WAIT } from './g3-kit';
import { BROWSER, open } from './launch';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await start();
});
afterAll(async () => {
  await ext?.close();
});

const EMAIL = '[aria-label^="Email from security@github.com: Your verification code"]';
const CHILDREN = { css: '#app > *' };

const popup = () => open(ext, 'popup.html');
const childCount = (page: TestExtensionPage) =>
  run(page, () => document.querySelector('#app')?.children.length ?? 0);

/** Opens a page with a recorder for errors thrown while it loads. */
async function recordingErrors(path: string) {
  await ext.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { errorsSeen: string[] }).errorsSeen = seen;
    addEventListener('error', (e) => seen.push(String((e as ErrorEvent).message)));
    addEventListener('unhandledrejection', (e) =>
      seen.push(String((e as PromiseRejectionEvent).reason))
    );
  });
  try {
    return await open(ext, path);
  } finally {
    await ext.clearInitScripts();
  }
}

describe(`${BROWSER}: popup basics`, () => {
  test('mailbox omits the redundant setup checklist and retains normal controls', async () => {
    const page = await popup();
    await page.expect('#button-copy-email', WAIT).toBeVisible();
    await page.expect({ css: '#onboarding-checklist-title' }).toHaveCount(0);
    await page.expect({ text: "You're all set - finish your setup", exact: true }).toHaveCount(0);
    await page.close();
  });

  test('popup renders with its title and no sideways scroll at 400px', async () => {
    const page = await popup();
    await retry(async () => expect(await childCount(page)).toBeGreaterThan(0));
    expect(await page.evaluate<string>('document.title')).toBe(en.actionTitle.tempMailAndAutofill);
    await page.setViewportSize(400, 600);
    await retry(async () => expect(await page.evaluate<number>('innerWidth')).toBe(400));
    expect(
      await run(
        page,
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      )
    ).toBe(false);
    await page.close();
  });

  test('popup logs no errors while loading', async () => {
    const page = await recordingErrors('popup.html');
    await page.expect({ ...CHILDREN, nth: 'first' }, WAIT).toBeVisible();
    expect(await page.evaluate<string[]>('window.errorsSeen')).toEqual([]);
    await page.close();
  });

  test('sidepanel renders with its title', async () => {
    const page = await open(ext, 'sidepanel.html', { width: 800, height: 700 });
    await retry(async () => expect(await childCount(page)).toBeGreaterThan(0));
    expect(await page.evaluate<string>('document.title')).toBe(en.actionTitle.tempMailAndAutofill);
    await page.close();
  });

  test('app.html renders', async () => {
    const page = await open(ext, 'app.html', { width: 900, height: 700 });
    await retry(async () => expect(await childCount(page)).toBeGreaterThan(0));
    await page.close();
  });

  test('footer navigation is present with at least two items', async () => {
    const page = await popup();
    await page.expect('.floating-nav', WAIT).toBeVisible();
    expect(
      await run(
        page,
        () =>
          [...document.querySelectorAll('footer button, nav button')].filter((b) =>
            b.querySelector('span')
          ).length
      )
    ).toBeGreaterThanOrEqual(2);
    await page.close();
  });
});

describe(`${BROWSER}: mail list and reader`, () => {
  test('shows the seeded address and message', async () => {
    const page = await popup();
    await page
      .expect({ role: 'group', name: 'Select email address' }, WAIT)
      .toContainText('demo.user');
    await page.expect({ css: EMAIL, nth: 'first' }, WAIT).toBeVisible();
    await page.expect({ text: 'Your verification code', nth: 'first' }).toBeVisible();
    await page.close();
  });

  test('opening a message shows its body and code badge', async () => {
    const page = await popup();
    await press(page, EMAIL, 'Enter');
    await page.expect({ text: 'security@github.com', nth: 'first' }, WAIT).toBeVisible();
    await page
      .expect('.email-body', WAIT)
      .toContainText('Your GitHub verification code is 482901.');
    await page.expect({ role: 'button', name: '482901', nth: 'first' }).toBeVisible();
    await page.close();
  });

  test('labeling a message adds a counted tab that filters', async () => {
    const page = await popup();
    await press(page, EMAIL, 'Enter');
    await click(page, { role: 'button', name: 'Add label' });
    await page.fill('[placeholder="e.g. Banking, Shopping"]', 'e2e-priority', WAIT);
    await click(page, { role: 'button', name: 'Save', within: { role: 'dialog' } });
    await page.expect({ role: 'dialog' }).toHaveCount(0);
    await click(page, { role: 'button', name: 'Back', nth: 'first' });
    const tab = { role: 'button', name: /e2e-priority \(1\)/ };
    await page.expect(tab, WAIT).toBeVisible();
    await click(page, tab);
    await page.expect({ text: 'Your verification code', nth: 'first' }, WAIT).toBeVisible();
    await page.expect({ text: 'GitHub', nth: 'first' }).toBeVisible();
    await page.close();
  });
});

/** Measures the action strip of the address selector once it stops moving. */
const stripMetrics = (page: TestExtensionPage) =>
  run(page, async () => {
    await document.fonts.ready;
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished)
    );
    const row = document.querySelector('#button-strip-archive')?.parentElement as HTMLElement;
    const bounds = row.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(row).columnGap);
    const buttons = [...row.querySelectorAll<HTMLElement>('[role="button"]')];
    const boxes = buttons.map((b) => b.getBoundingClientRect());
    return {
      left: bounds.left,
      right: bounds.right,
      gap,
      buttons: buttons.map((button, i) => {
        const style = getComputedStyle(button);
        const label = button.querySelector('span');
        return {
          left: boxes[i].left,
          right: boxes[i].right,
          height: boxes[i].height,
          font: parseFloat(style.fontSize),
          icon: button.querySelector('svg')?.getBoundingClientRect().width ?? 0,
          columnGap: parseFloat(style.gap),
          rowGap: parseFloat(style.rowGap),
          outerGap: i ? boxes[i].left - boxes[i - 1].right : gap,
          labelOverflow: label ? label.scrollWidth - label.clientWidth : 0,
        };
      }),
    };
  });

async function expectStrip(page: TestExtensionPage) {
  const row = { css: 'div:has(> #button-strip-archive)' };
  await page.expect(row, WAIT).toHaveAttribute('data-action-tier', 'XS');
  await page.expect(row).toHaveAttribute('data-responsive-button-layout-interior', 'fit');
  await page.expect(row).toHaveAttribute('data-responsive-button-layout-state', /.+/);
}

const height = (page: TestExtensionPage, selector: string) =>
  run(page, (s: string) => getComputedStyle(document.querySelector(s) as Element).height, selector);

describe(`${BROWSER}: address selector fitting`, () => {
  test('dialog action strip follows the XS fitting', async () => {
    const page = await popup();
    await page.setViewportSize(360, 640);
    await click(page, '#button-open-dropdown');
    await expectStrip(page);
    await retry(async () => expect(await height(page, '#button-create-new-mail')).toBe('40px'));
    await retry(async () => {
      const m = await stripMetrics(page);
      expect(m.buttons).toHaveLength(4);
      expect(m.buttons[0].left).toBeGreaterThanOrEqual(m.left - 1);
      expect(m.buttons[3].right).toBeLessThanOrEqual(m.right + 1);
      const gaps = m.buttons.slice(1).map((b) => b.outerGap);
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
      for (const gap of gaps) expect(Math.abs(gap - m.gap)).toBeLessThan(1);
      for (const b of m.buttons) {
        expect(b.height).toBe(56);
        expect(b.font).toBeGreaterThanOrEqual(12);
        expect(b.icon).toBeGreaterThanOrEqual(16);
        expect(b.columnGap).toBeGreaterThanOrEqual(3);
      }
    });
    await page.close();
  });

  test('bottom sheet follows the same XS fitting', async () => {
    const page = await open(ext, 'popup.html', {
      settings: { dialogPresentationBottomSheet: true },
    });
    await click(page, '#button-open-dropdown');
    await expectStrip(page);
    await retry(async () => {
      const m = await stripMetrics(page);
      expect(m.buttons).toHaveLength(4);
      for (const b of m.buttons) {
        expect(b.height).toBe(56);
        expect(b.font).toBeGreaterThanOrEqual(12);
        expect(b.icon).toBeGreaterThanOrEqual(16);
        expect(b.rowGap).toBeGreaterThanOrEqual(3);
        expect(Math.abs(b.outerGap - m.gap)).toBeLessThan(1);
        expect(b.labelOverflow).toBe(0);
      }
    });
    const footer = '.account-selector-sticky-actions';
    await page.expect(footer).toHaveAttribute('data-action-tier', 'S');
    const gap = await run(
      page,
      (s: string) => parseFloat(getComputedStyle(document.querySelector(s) as Element).columnGap),
      footer
    );
    expect(gap).toBeGreaterThanOrEqual(4);
    expect(gap).toBeLessThanOrEqual(12);
    await retry(async () => {
      const heights = await run(
        page,
        (s: string) => {
          const buttons = [...document.querySelectorAll(`${s} button`)];
          return [buttons[0], buttons[buttons.length - 1]].map((b) => getComputedStyle(b).height);
        },
        footer
      );
      expect(heights).toEqual(['40px', '40px']);
    });
    await page.close();
  });
});

describe(`${BROWSER}: installed demo mode`, () => {
  test('creates a new demo address', async () => {
    const page = await open(ext, 'popup.html', { legacyDemo: true });
    await click(page, { role: 'button', name: 'Open account list', exact: true });
    await click(page, '#button-create-new-mail');
    await click(page, { role: 'button', name: 'Create new address', exact: true });
    await page
      .expect({ role: 'group', name: 'Select email address' }, WAIT)
      .toContainText('@example.com');
    await page
      .expect('[data-address-trigger]')
      .not.toHaveAttribute('aria-label', 'Open account list: demo.user@example.com');
    await page.close();
  });

  test('simulates receiving mail from the developer settings', async () => {
    const page = await open(ext, 'app.html?view=settings', {
      legacyDemo: true,
      width: 1280,
      height: 720,
    });
    const simulate = { role: 'button', name: /Simulate new mail/i };
    await page.expect(simulate, WAIT).toBeVisible();
    await click(page, simulate);
    await page
      .expect(
        { css: '[data-toast-container]', hasText: 'Demo message received', nth: 'first' },
        WAIT
      )
      .toBeVisible();
    await page.setViewportSize(360, 600);
    await page.goto('popup.html?view=mailbox');
    await page.expect({ role: 'tab', name: 'All (2)', exact: true }, WAIT).toBeVisible();
    await page.close();
  });
});

async function freshInstall() {
  const page = await popup();
  await ext.storage.clear();
  await page.reload();
  // The welcome animation covers the dialog until it is done.
  await page.expect({ role: 'dialog', nth: 'first' }, WAIT).toBeVisible();
  await page.expect({ css: '.welcome-intro' }, { timeoutMs: 20_000 }).toHaveCount(0);
  return page;
}

describe(`${BROWSER}: onboarding`, () => {
  test('closing onboarding opens the empty mailbox and its navigation', async () => {
    const page = await freshInstall();
    const welcome = { css: '[role="dialog"][aria-labelledby="onboarding-title"]' };
    await click(page, { role: 'button', name: 'Close', exact: true, within: welcome });
    await page.expect(welcome).toBeHidden();
    await page.expect('nav[aria-label="Main navigation"]', WAIT).toBeVisible();
    await Bun.sleep(1000);
    await page.expect({ role: 'dialog', name: 'Your temporary email' }).toHaveCount(0);
    await page.close();
  });

  test('completes onboarding with a mocked provider', async () => {
    const route = await ext.route(/\/ajax\.php/, {
      status: 200,
      json: {
        email_addr: 'mocked.user@guerrillamail.com',
        email_timestamp: Math.round(Date.now() / 1000),
        alias: 'mockalias',
        sid_token: 'mocksidtoken',
      },
    });
    try {
      const page = await freshInstall();
      await click(page, { role: 'button', name: /Get Started/i });
      await page.expect({ role: 'radio', name: 'Guerrilla Mail', exact: true }, WAIT).toBeChecked();
      const create = { role: 'button', name: 'Create address', exact: true };
      await page.expect(create).toBeEnabled();
      await click(page, create);
      await page.expect('.floating-nav', WAIT).toBeVisible();
      await retry(async () => {
        const { addresses } = await ext.storage.get('addresses');
        expect((addresses as { address: string }[] | undefined)?.map((a) => a.address)).toEqual([
          'mocked.user@guerrillamail.com',
        ]);
      });
      await page.close();
    } finally {
      route.unroute();
    }
  });
});

describe(`${BROWSER}: buttons, keyboard and theme`, () => {
  test('all visible buttons have accessible names', async () => {
    const page = await popup();
    await page.expect('.floating-nav', WAIT).toBeVisible();
    const names = await run(page, () =>
      [...document.querySelectorAll('#app button')]
        .filter((b) => {
          const style = getComputedStyle(b);
          return (
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            b.getBoundingClientRect().width > 0
          );
        })
        .map(
          (b) =>
            b.textContent?.trim() ||
            b.getAttribute('aria-label') ||
            b.getAttribute('aria-labelledby') ||
            b.getAttribute('title') ||
            ''
        )
    );
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !name)).toEqual([]);
    await page.close();
  });

  test('buttons use rounded-xl rather than rounded-lg', async () => {
    const page = await popup();
    await page.expect({ css: 'button.rounded-xl', nth: 'first' }, WAIT).toBeVisible();
    const html = await page.evaluate<string>("document.querySelector('#app').innerHTML");
    expect((html.match(/class="[^"]*rounded-lg[^"]*"/g) ?? []).length).toBeLessThan(20);
    await page.close();
  });

  test('Tab moves focus between interactive elements', async () => {
    const page = await popup();
    await page.expect('.floating-nav', WAIT).toBeVisible();
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
    expect(
      await run(page, () =>
        document.activeElement?.matches('button, input, a, select, textarea, [role="button"]')
      )
    ).toBe(true);
    await page.close();
  });

  test('theme tokens are applied', async () => {
    const page = await popup();
    await retry(async () =>
      expect(
        await run(page, () =>
          getComputedStyle(document.documentElement).getPropertyValue('--md-primary').trim()
        )
      ).not.toBe('')
    );
    await page.close();
  });
});

async function setContent(html: string) {
  const page = await popup();
  await page.expect('.floating-nav', WAIT).toBeVisible();
  await run(
    page,
    (markup: string) => {
      document.body.innerHTML = markup;
    },
    html
  );
  return page;
}

const SIGNUP = `<form id="signup-form" action="/register">
  <label>Email<input type="email" name="email" id="email"></label>
  <label>Password<input type="password" name="password" id="password"></label>
  <label>Confirm Password<input type="password" id="confirm_password"></label>
  <label><input type="checkbox" name="terms" id="terms"> I agree to the Terms</label>
  <button type="submit">Create Address</button></form>`;

describe(`${BROWSER}: fixture DOM smoke checks (not detector coverage)`, () => {
  test('signup fixture has the fields, takes values, and leaves terms unchecked', async () => {
    const page = await setContent(SIGNUP);
    await page.expect({ css: 'input[type="email"]' }).toHaveCount(1);
    await page.expect({ css: 'input[type="password"]' }).toHaveCount(2);
    await page.expect('input[name="terms"]').toBeChecked(false);
    await page.fill('input[type="email"]', 'tmp@example.com');
    await page.fill('#password', 'Pass1234!');
    await page.expect('input[type="email"]').toHaveValue('tmp@example.com');
    await page.expect('#password').toHaveValue('Pass1234!');
    await page.close();
  });

  test('OTP fixtures take a code whole and by character', async () => {
    const page = await setContent(
      `<input autocomplete="one-time-code" name="otp">${Array.from({ length: 6 }, (_, i) => `<input maxlength="1" id="otp-${i + 1}">`).join('')}`
    );
    await page.expect({ css: 'input[autocomplete="one-time-code"]' }).toHaveCount(1);
    await page.fill('input[autocomplete="one-time-code"]', '123456');
    await page.expect('input[autocomplete="one-time-code"]').toHaveValue('123456');
    await page.expect({ css: 'input[maxlength="1"]' }).toHaveCount(6);
    for (let i = 1; i <= 6; i++) await page.fill(`#otp-${i}`, String(i));
    for (let i = 1; i <= 6; i++) await page.expect(`#otp-${i}`).toHaveValue(String(i));
    await page.close();
  });

  test('the demo signup checkout page is served on the localhost origin', async () => {
    const file = fileURLToPath(
      new URL('../fixtures/demo-pages/signup-checkout.html', import.meta.url)
    );
    const route = await ext.route(`${DEMO_FIXTURE_ORIGIN}/*`, {
      status: 200,
      contentType: 'text/html',
      body: await Bun.file(file).text(),
    });
    try {
      const page = await ext.openPage(`${DEMO_FIXTURE_ORIGIN}/demo/signup-checkout.html`);
      expect(await page.evaluate<string>('document.title')).toMatch(/Checkout|Registration|Sign/i);
      await page.expect({ css: 'input[type="email"]', nth: 'first' }, WAIT).toBeVisible();
      await page.close();
    } finally {
      route.unroute();
    }
  });
});
