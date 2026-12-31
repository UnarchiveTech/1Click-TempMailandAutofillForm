/**
 * The on-page autofill controls on a real web page. Ported from the Playwright
 * spec autofill. The controls sit in a closed shadow root and only take trusted
 * input, so targets use `pierce` and clicks are real.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import type { PageTarget, RouteHandle, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, open } from './launch';
import { activateTab } from './tabs';

setDefaultTimeout(120_000);

const ORIGIN = 'https://signup.example.com';
const DOMAIN = 'signup.example.com';
const SIGNUP = `${ORIGIN}/demo/signup-checkout.html`;
const CHECKOUT = readFileSync(
  new URL('../fixtures/demo-pages/signup-checkout.html', import.meta.url),
  'utf8'
);
const API = '(globalThis.browser ?? chrome)';

type Row = Record<string, unknown> & {
  id: string;
  domain?: string;
  email: string;
  username?: string;
  password?: string;
  verified?: boolean;
  signupAttemptId?: string;
  signupStatus?: string;
  emailVerificationStatus?: string;
  verificationNotifiedAt?: number;
};

let ext: TestExtensionHandle;
let routes: RouteHandle[] = [];
let opened: TestExtensionPage[] = [];

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

async function serve(url: string, body: string) {
  routes.push(await ext.route(url, { contentType: 'text/html', body }));
}

/** Calls the extension from its own page. */
const run = <T>(ctl: TestExtensionPage, body: string) =>
  ctl.evaluate<T>(`(async () => { const api = ${API}; ${body} })()`);

async function until<T>(
  read: () => Promise<T> | T,
  done: (value: T) => boolean,
  what: string,
  timeoutMs = 10_000
) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}: ${String(value)}`);
    await Bun.sleep(50);
  }
}

const stored = async <T>(key: string) => (await ext.storage.get([key]))[key] as T;
const logins = async () => (await stored<Row[] | undefined>('loginInfo')) ?? [];

/** Opens the fixture page on a fresh seed, with an extension page beside it. */
async function signupPage({ legacyDemo = false, settings = {} } = {}) {
  for (const route of routes) route.unroute();
  routes = [];
  for (const page of opened) await page.close().catch(() => undefined);
  opened = [];
  const ctl = await open(ext, 'popup.html', { legacyDemo, settings });
  if (BROWSER === 'firefox') await ext.permissions.grant({ origins: ['<all_urls>'] });
  await serve(SIGNUP, CHECKOUT);
  const page = await ext.openPage(SIGNUP);
  await page.setViewportSize(1280, 1000);
  // ExtKitJS gives each page its own window, and Chrome can call a covered one hidden, which
  // slows the timers that filling types on. Sharing one window keeps the active tab visible.
  await activate(ctl);
  opened.push(page, ctl);
  return { ctl, page };
}

const exactly = (text: string) => new RegExp(`^\\s*${text.replace(/\./g, '\\.')}\\s*$`);
const button = (text: string) => ({ css: 'button', hasText: exactly(text), pierce: true });
const titled = (title: string) => ({ css: `button[title="${title}"]`, pierce: true });
const FILL_ALL = titled('Autofill all fields');
const TOOLBAR = { css: 'button.fill-all-button', pierce: true };
const FIELD_ICONS = titled('Auto-fill this field');

/** Real click on a control, once it has stopped moving. */
async function press(page: TestExtensionPage, target: PageTarget) {
  await page.expect(target, { timeoutMs: 10_000 }).toBeVisible();
  let previous = '';
  await until(
    async () => {
      const box = JSON.stringify(await page.boundingBox(target));
      const still = box === previous;
      previous = box;
      if (!still) await Bun.sleep(150);
      return still;
    },
    Boolean,
    'the control to stop moving'
  );
  await page.click(target, { real: true });
}

const empty = async (page: TestExtensionPage, ...selectors: string[]) => {
  for (const selector of selectors) expect(await page.value(selector)).toBe('');
};
/** The value once filling has finished: it types letter by letter. */
async function filled(page: TestExtensionPage, selector: string) {
  let previous = '';
  return until(
    async () => {
      const text = await page.value(selector);
      const done = /\S/.test(text) && text === previous;
      previous = text;
      if (!done) await Bun.sleep(400);
      return done ? text : '';
    },
    (text) => text !== '',
    `${selector} to be filled`,
    20_000
  );
}

const tabOf = (url: string) =>
  `const tab = (await api.tabs.query({})).find((tab) => tab.url === ${JSON.stringify(url)});`;
const activate = (ctl: TestExtensionPage) => activateTab(ctl, SIGNUP);
const sendTab = <T>(ctl: TestExtensionPage, message: object) =>
  run<T>(
    ctl,
    `${tabOf(SIGNUP)}
     try { return await api.tabs.sendMessage(tab.id, ${JSON.stringify(message)}); }
     catch (error) { return { success: false, error: String(error) }; }`
  );

test(`${BROWSER}: workflow review stays mandatory with preview off and never submits`, async () => {
  const { ctl, page } = await signupPage({
    settings: { smartAutofillSettings: { dryRunPreview: false } },
  });
  await page.expect(TOOLBAR, { timeoutMs: 10_000 }).toHaveCount(1);
  await page.evaluate(`document.querySelector('form').addEventListener('submit', () => {
    document.documentElement.dataset.workflowSubmitted = 'true';
  })`);
  const invoke = () =>
    sendTab<{ success: boolean }>(ctl, {
      type: 'reviewSignup',
      domain: DOMAIN,
      email: 'demo.user@example.com',
    });
  const cancelled = invoke();
  await page.expect(button('Cancel'), { timeoutMs: 10_000 }).toBeVisible();
  await empty(page, '#email');
  await press(page, button('Cancel'));
  expect((await cancelled).success).toBe(false);
  await empty(page, '#email');
  const confirmed = invoke();
  await page.expect(button('Fill form'), { timeoutMs: 10_000 }).toBeVisible();
  await empty(page, '#email');
  await press(page, button('Fill form'));
  expect((await confirmed).success).toBe(true);
  await page.expect('#email').toHaveValue('demo.user@example.com');
  expect(await page.evaluate('document.documentElement.dataset.workflowSubmitted ?? null')).toBe(
    null
  );
});

test(`${BROWSER}: signup tracking scopes submission, resumes and confirms the exact account`, async () => {
  const { ctl, page } = await signupPage();
  const pendingUrl = `${ORIGIN}/__e2e__/verify-email?next=/dashboard`;
  const confirmationUrl = `${ORIGIN}/__e2e__/email-confirmed?token=offline-test`;
  const origins = () =>
    run<string>(ctl, `return JSON.stringify((await api.permissions.getAll()).origins?.sort());`);
  const existing = await origins();
  await serve(
    pendingUrl,
    '<!doctype html><html><head><title>Welcome</title></head><body><h1>Your account has been created.</h1><p>Check your email and click the confirmation link.</p></body></html>'
  );
  await serve(
    SIGNUP,
    `<!doctype html><html><body style="margin:100px;font:16px sans-serif"><h1>Create account</h1><p hidden>Registration complete</p><form id="signup"><label>Email<input id="email" type="email" required></label><label>Password<input id="pw" type="password" autocomplete="new-password" required></label><button type="submit">Create account</button></form><button id="unrelated" type="button">Continue shopping</button><script>document.querySelector('form').addEventListener('submit',e=>{e.preventDefault();if(e.isTrusted)location.href='/__e2e__/verify-email?next=/dashboard';});</script></body></html>`
  );
  await page.reload();
  await press(page, FILL_ALL);
  await press(page, button('Fill form'));
  const account = async () => (await logins()).find((r) => !!r.signupAttemptId);
  const original = (await until(account, (row) => !!row, 'the signup attempt')) as Row;
  await page.click('#unrelated', { real: true });
  await page.evaluate(
    `document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))`
  );
  await until(account, (row) => row?.signupStatus === 'pending_submit', 'pending submit');
  await page.reload();
  await page.expect('#email').toBeVisible();
  await page.expect(TOOLBAR, { timeoutMs: 10_000 }).toHaveCount(1);
  await page.fill('#email', original.email);
  await page.fill('#pw', 'Offline-regression-Password1!');
  await page.evaluate(
    `document.querySelector('#email').setCustomValidity('invalid for this test')`
  );
  const create = 'button[type="submit"]';
  await page.click(create, { real: true });
  expect((await account())?.signupStatus).toBe('pending_submit');
  await page.evaluate(`document.querySelector('#email').setCustomValidity('')`);
  await ext.storage.set({
    loginInfo: [
      {
        id: 'other-same-site',
        domain: DOMAIN,
        email: 'other@example.com',
        timestamp: Date.now() + 1,
        signupStatus: 'pending_submit',
        verified: false,
      },
      ...(await logins()),
    ],
  });
  // The trusted submit, rather than a click or a URL label, advances A.
  await page.click(create, { real: true });
  await until(account, (row) => row?.emailVerificationStatus === 'pending', 'pending email');
  await page.waitForURL(pendingUrl);
  expect((await account())?.signupStatus).toBe('verified');
  await serve(
    pendingUrl,
    '<!doctype html><html><head><title>Welcome</title></head><body><p>Check your email and click the confirmation link.</p></body></html>'
  );
  await page.goto(pendingUrl);
  await page.expect({ text: 'Check your email and click the confirmation link.' }).toBeVisible();
  expect((await account())?.emailVerificationStatus).toBe('pending');
  await serve(
    confirmationUrl,
    '<!doctype html><html><body><p>Your email address has been confirmed.</p></body></html>'
  );
  await ext.storage.set({
    'storedEmailsByAddress_demo-inbox-1': [
      {
        id: 'confirmation-mail',
        from: `mail@${DOMAIN}`,
        received_at: Date.now(),
        body_plain: 'Confirm your email',
        original_inbox: original.email,
        magicLinks: [{ url: confirmationUrl, host: DOMAIN }],
      },
    ],
  });
  const confirmedPage = await ext.waitForPage(async () => {
    const response = await run<{ success: boolean }>(
      ctl,
      `return api.runtime.sendMessage({ type: 'openSignupVerificationLink',
         url: ${JSON.stringify(confirmationUrl)}, addressId: 'demo-inbox-1' });`
    );
    expect(response.success).toBe(true);
  });
  opened.push(confirmedPage);
  await confirmedPage.expect({ text: 'Your email address has been confirmed.' }).toBeVisible();
  const done = await until(account, (r) => r?.emailVerificationStatus === 'confirmed', 'confirmed');
  expect(done?.verificationNotifiedAt).toBeTruthy();
  const other = (await logins()).find((r) => r.id === 'other-same-site');
  expect({ verified: other?.verified, status: other?.signupStatus }).toEqual({
    verified: false,
    status: 'pending_submit',
  });
  expect(await origins()).toBe(existing);
});

test(`${BROWSER}: open-shadow signup fields do not wait for the idle-frame probe`, async () => {
  const { page } = await signupPage();
  await serve(
    SIGNUP,
    '<!doctype html><html><body><div id="auth"></div><script>performance.mark("signup-fields-inserted");document.getElementById("auth").attachShadow({mode:"open"}).innerHTML=\'<form><h1>Create account</h1><label>Email<input type="email" autocomplete="email"></label><label>Password<input type="password" autocomplete="new-password"></label></form>\';</script></body></html>'
  );
  await page.reload();
  await until(
    () => page.count(FIELD_ICONS),
    (count) => count >= 2,
    'both field icons',
    6500
  );
  const ms = await page.evaluate<number>(
    `performance.measure('signup-detection', 'signup-fields-inserted').duration`
  );
  expect(ms).toBeLessThan(1500);
});

test(`${BROWSER}: the saved-login action fills the fields without submitting`, async () => {
  const { ctl, page } = await signupPage();
  const encrypted = await run<{ success: boolean; encrypted: string }>(
    ctl,
    `return api.runtime.sendMessage({ type: 'encryptData', text: 'Test-only-password-37!' });`
  );
  expect(encrypted.success).toBe(true);
  await ext.storage.set({
    loginInfo: [
      {
        id: 'test-saved-login',
        domain: DOMAIN,
        addressId: 'demo-inbox-1',
        email: 'saved.user@example.com',
        password: encrypted.encrypted,
        timestamp: Date.now(),
      },
    ],
    smartAutofillSettings: {
      dryRunPreview: false,
      humanLikeFilling: false,
      humanLikeTiming: false,
      autoClickSubmitButtons: false,
    },
  });
  await serve(
    SIGNUP,
    '<!doctype html><html><body style="margin:80px;font:16px system-ui"><h1>Sign in</h1><form><label>Email<input type="email" autocomplete="email" id="email"></label><label>Password<input type="password" autocomplete="current-password" id="password"></label><button type="submit">Sign in</button></form><script>document.querySelector("form").addEventListener("submit",e=>{e.preventDefault();document.body.dataset.submitted="yes";});</script></body></html>'
  );
  await page.reload();
  // A click comes from the tab in front, the only one given a saved password.
  await activate(ctl);
  await press(page, { ...TOOLBAR, hasText: exactly('Re-use identity') });
  await page.expect('#email', { timeoutMs: 10_000 }).toHaveValue('saved.user@example.com');
  await page.expect('#password').toHaveValue('Test-only-password-37!');
  expect(await page.evaluate('document.body.dataset.submitted ?? null')).toBe(null);
});

for (const transition of ['insert fields', 'reveal fields']) {
  test(`${BROWSER}: login detection responds promptly when pages ${transition}`, async () => {
    const { ctl, page } = await signupPage();
    await serve(
      SIGNUP,
      `<!doctype html><html><head><style>
      body{font:16px system-ui;margin:80px}input{display:block;width:260px;height:40px;margin:12px 0}
      </style></head><body><h1>Sign in</h1><form id="login"></form></body></html>`
    );
    await page.reload();
    await until(
      () => sendTab<{ ok?: boolean }>(ctl, { type: 'ping' }),
      (answer) => answer?.ok === true,
      'the content script'
    );
    // Deliberately arrive after the 1s startup retry and its 500ms idle
    // budget, otherwise that retry can hide a missed mutation notification.
    const age = () => page.evaluate<number>('performance.now()');
    await until(age, (ms) => ms > 1800, 'the startup retry to pass');
    if (transition === 'reveal fields') {
      await page.evaluate(`(() => {
        const form = document.querySelector('form');
        form.hidden = true;
        form.innerHTML = '<input type="email" autocomplete="email"><input type="password" autocomplete="current-password">';
      })()`);
      await sendTab(ctl, { type: 'checkFormDetected' });
      await until(age, (ms) => ms > 2200, 'the hidden scan to settle');
    }
    await activate(ctl);
    await ctl.expect({ css: '#button-autofill' }).toHaveCount(0);
    const started = performance.now();
    await page.evaluate(
      transition === 'reveal fields'
        ? `document.querySelector('form').hidden = false`
        : `(() => {
            const email = document.createElement('input');
            email.type = 'email'; email.autocomplete = 'email';
            const password = document.createElement('input');
            password.type = 'password'; password.autocomplete = 'current-password';
            document.querySelector('form').append(email, password);
          })()`
    );
    await until(
      () => page.count(FIELD_ICONS),
      (count) => count >= 2,
      'both field icons',
      6500
    );
    expect(performance.now() - started).toBeLessThan(1500);
    // The popup can be back in front by now, and it reads whichever tab is active.
    await activate(ctl);
    // The dock initially shows Verification. Detecting a form must make the
    // Autofill tab available; its actions mount only when it is chosen.
    const tab = { role: 'tab', name: 'Autofill', exact: true };
    await ctl.expect(tab, { timeoutMs: 1500 }).toBeVisible();
    await ctl.click(tab);
    await ctl.expect('#button-autofill', { timeoutMs: 1500 }).toBeVisible();
  });
}

test(`${BROWSER}: progressive email review keeps Continue clickable as the form changes`, async () => {
  const { page } = await signupPage();
  await serve(
    SIGNUP,
    `<!doctype html><html><head><style>
    body{margin:0;font:16px system-ui}main{box-sizing:border-box;width:368px;margin:194px auto;padding:32px}
    h2{margin:0 0 20px}label{display:block;margin-bottom:8px}input,button[type=submit]{box-sizing:border-box;width:304px;height:40px}
    button[type=submit]{margin-top:16px}#error{margin:8px 0}
    </style></head><body><main><h2>Continue with phone number or email</h2><form>
    <label id="entry-label" for="entry">Phone number or email</label><input id="entry" name="username" autocomplete="username webauthn" aria-labelledby="entry-label" placeholder="Phone number or email">
    <input name="fullname" type="hidden"><input name="phone" disabled hidden><input type="password" hidden>
    <button type="submit">Continue</button></form></main><script>document.querySelector('form').addEventListener('submit',event=>event.preventDefault());</script></body></html>`
  );
  await page.reload();
  await press(page, TOOLBAR);
  await page.expect(button('Fill form'), { timeoutMs: 10_000 }).toBeVisible();
  // Exactly one correctable row: the only editable field is email.
  await page.expect(button('Correct field')).toHaveCount(1);
  await press(page, button('Fill form'));
  await page.expect('#entry').toHaveValue('demo.user@example.com');
  await page.expect(button('Reset'), { timeoutMs: 10_000 }).toBeVisible();
  const SUBMIT = 'button[type="submit"]';
  const assertNoOverlap = async () => {
    const onTop = await page.evaluate(`(() => {
      const el = document.querySelector('${SUBMIT}');
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
    })()`);
    expect(onTop).toBe(true);
    await page.expect(TOOLBAR).toHaveCount(1);
    const submit = await page.boundingBox(SUBMIT);
    const control = await page.boundingBox(TOOLBAR);
    expect(
      control.x < submit.x + submit.width &&
        control.x + control.width > submit.x &&
        control.y < submit.y + submit.height &&
        control.y + control.height > submit.y
    ).toBe(false);
  };
  await assertNoOverlap();
  // Real validation insertions change geometry without scrolling/resizing.
  await page.evaluate(`(() => {
    const error = document.createElement('p');
    error.id = 'error';
    error.textContent = 'Review your email address';
    document.querySelector('form').insertBefore(error, document.querySelector('${SUBMIT}'));
  })()`);
  await until(
    async () => {
      if ((await page.count(TOOLBAR)) !== 1) return false;
      const submit = await page.boundingBox(SUBMIT);
      return (await page.boundingBox(TOOLBAR)).y >= submit.y + submit.height;
    },
    Boolean,
    'the toolbar to move below Continue'
  );
  await assertNoOverlap();
});

test(`${BROWSER}: username recovery preserves other fields and the final saved login`, async () => {
  const { page } = await signupPage();
  await page.evaluate(`(() => {
    const group = document.createElement('div');
    group.innerHTML = '<label for="username">Username</label><input id="username" name="username" autocomplete="username" aria-describedby="username-error"><span id="username-error" role="alert"></span>';
    document.querySelector('#shop').prepend(group);
  })()`);
  // Wait for the added field's own control, not the old toolbar.
  await until(
    async () => {
      const field = await page.boundingBox('#username');
      for (let nth = 0; nth < (await page.count(FIELD_ICONS)); nth++) {
        const box = await page.boundingBox({ ...FIELD_ICONS, nth });
        if (
          box.x >= field.x &&
          box.x < field.x + field.width &&
          box.y >= field.y &&
          box.y < field.y + field.height
        )
          return true;
      }
      return false;
    },
    Boolean,
    'the username control'
  );
  await press(page, FILL_ALL);
  await press(page, button('Fill form'));
  const firstUsername = await filled(page, '#username');
  await filled(page, '#pw');
  const saved = async () => (await logins()).find((r) => r.domain === DOMAIN);
  await until(saved, (r) => r?.username === firstUsername, 'the saved username');
  const initial = (await saved()) as Row;
  expect(initial.id).toBeTruthy();
  expect(initial.verified).toBe(false);
  const email = await page.value('#email');
  const password = await page.value('#pw');
  const firstName = await page.value('#fn');

  await page.evaluate(`(() => {
    const input = document.querySelector('#username');
    input.minLength = 6; input.maxLength = 16; input.pattern = '[a-z0-9]{6,16}';
    input.setAttribute('aria-invalid', 'true');
    document.querySelector('#username-error').textContent = 'Username already taken';
  })()`);
  await page.expect(button('Generate another'), { timeoutMs: 10_000 }).toBeVisible();
  // A server-rendered rejection: the document reloads with the fields intact.
  const rejected = await page.evaluate<string>(`(() => {
    const form = document.querySelector('#shop');
    for (const input of form.querySelectorAll('input')) input.setAttribute('value', input.value);
    for (const option of form.querySelectorAll('option')) option.toggleAttribute('selected', option.selected);
    return '<!doctype html><html><head><meta charset="utf-8">' + (document.querySelector('style')?.outerHTML || '')
      + '</head><body>' + form.outerHTML
      + '<script>document.getElementById("shop").addEventListener("submit", event => event.preventDefault());</scr' + 'ipt></body></html>';
  })()`);
  await serve(SIGNUP, rejected);
  await page.reload();
  await page.expect(button('Generate another'), { timeoutMs: 10_000 }).toBeVisible();
  // No automatic replacement: the rejected value survives until the click.
  await page.expect('#username').toHaveValue(firstUsername);
  await press(page, button('Generate another'));
  const replacement = await until(
    () => page.value('#username'),
    (text) => text !== firstUsername,
    'a new username'
  );
  expect(replacement).toMatch(/^[a-z0-9]{6,16}$/);
  await until(saved, (r) => r?.username === replacement, 'the replacement to save');
  expect((await saved())?.id).toBe(initial.id);
  expect((await saved())?.password).toBe(initial.password);
  await page.expect('#email').toHaveValue(email);
  await page.expect('#pw').toHaveValue(password);
  await page.expect('#pw2').toHaveValue(password);
  await page.expect('#fn').toHaveValue(firstName);

  // A rerender replaces the input, then a format error offers only editing.
  await page.evaluate(`(() => {
    const input = document.querySelector('#username');
    input.replaceWith(input.cloneNode(true));
    document.querySelector('#username-error').textContent = 'Invalid username: use lowercase letters and digits';
  })()`);
  await page.expect(button('Edit username'), { timeoutMs: 10_000 }).toBeVisible();
  await page.expect(button('Generate another')).toHaveCount(0);
  await press(page, button('Edit username'));
  await page.expect('#username').toBeFocused();
  // Typed for real: the edit is only saved from trusted input.
  await page.evaluate(`document.querySelector('#username').select()`);
  await page.keyboard.type('mynewuser123');
  await page.keyboard.press('Tab');
  await until(saved, (r) => r?.username === 'mynewuser123', 'the edited username');
  expect((await saved())?.verified).toBe(false);
  await page.expect('#email').toHaveValue(email);
  await page.expect('#pw').toHaveValue(password);
  // No network signup: a real click then the site's success status.
  await page.evaluate(`window.alert = () => {}`);
  await page.click({ role: 'button', name: 'Create free account', exact: true }, { real: true });
  await page.evaluate(`(() => {
    document.querySelector('#username-error').textContent = '';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'Account created successfully';
    document.body.appendChild(status);
  })()`);
  await until(saved, (r) => r?.verified === true, 'verification');
  expect((await saved())?.username).toBe('mynewuser123');
  expect((await saved())?.id).toBe(initial.id);
});

test(`${BROWSER}: injects the Autofill All control and the in-field icons`, async () => {
  const { page } = await signupPage();
  await page.expect(FILL_ALL, { timeoutMs: 10_000 }).toHaveText('Autofill All');
  await until(
    () => page.count(FIELD_ICONS),
    (count) => count >= 2,
    'the field icons'
  );
});

test(`${BROWSER}: Autofill All fills every field and reveals the OTP and Reset controls`, async () => {
  const { page } = await signupPage();
  await press(page, FILL_ALL);
  await press(page, button('Fill form'));
  await page.expect('#email', { timeoutMs: 15_000 }).toHaveValue('demo.user@example.com');
  const password = await filled(page, '#pw');
  expect(password.length).toBeGreaterThanOrEqual(8);
  await page.expect('#pw2', { timeoutMs: 15_000 }).toHaveValue(password);
  for (const field of ['#fn', '#ln', '#phone', '#country']) await filled(page, field);
  await page.expect(titled('Wait for OTP'), { timeoutMs: 10_000 }).toHaveText('OTP');
  await page
    .expect(button('Reset'), { timeoutMs: 10_000 })
    .toHaveAttribute('title', 'Undo Autofill All and restore previous form values');
});

test(`${BROWSER}: preview Cancel closes the dialog without filling`, async () => {
  const { page } = await signupPage();
  await press(page, FILL_ALL);
  await press(page, button('Cancel'));
  await page.expect(button('Fill form')).toHaveCount(0);
  await Bun.sleep(3000); // filling pauses first, so an immediate check proves nothing
  await empty(page, '#email', '#pw');
});

test(`${BROWSER}: preview Cancel stays clickable during field correction`, async () => {
  const { page } = await signupPage();
  await press(page, FILL_ALL);
  await press(page, { ...button('Correct field'), nth: 0 });
  await until(
    () => page.evaluate<string>(`getComputedStyle(document.querySelector('#email')).outlineWidth`),
    (width) => width === '2px',
    'the field outline'
  );
  await press(page, button('Cancel'));
  await page.expect(button('Fill form')).toHaveCount(0);
  expect(await page.evaluate(`document.querySelector('#email').style.outline`)).toBe('');
  await Bun.sleep(3000);
  await empty(page, '#email', '#pw');
});

test(`${BROWSER}: preview Choose identity opens the picker without filling`, async () => {
  const { page } = await signupPage();
  await press(page, FILL_ALL);
  await press(page, button('Choose identity'));
  await page.expect(button('Create new identity'), { timeoutMs: 10_000 }).toBeVisible();
  await page.expect(button('Fill form')).toHaveCount(0);
  await empty(page, '#email', '#pw');
});

test(`${BROWSER}: the in-field menu picks the active address and fills it`, async () => {
  const { page } = await signupPage();
  await page.expect('#email').toBeVisible();
  const bounds = await page.boundingBox('#email');
  // Match the icon to the email field by position, not by insertion order.
  const nth = await until(
    async () => {
      for (let i = 0; i < (await page.count(FIELD_ICONS)); i++) {
        const box = await page.boundingBox({ ...FIELD_ICONS, nth: i });
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        if (
          x >= bounds.x - 24 &&
          x <= bounds.x + bounds.width + 24 &&
          y >= bounds.y &&
          y <= bounds.y + bounds.height
        )
          return i;
      }
      return -1;
    },
    (i) => i >= 0,
    'the email field icon'
  );
  await press(page, { ...FIELD_ICONS, nth });
  await press(page, button('demo.user@example.com'));
  await page.expect('#email', { timeoutMs: 15_000 }).toHaveValue('demo.user@example.com');
});

test(`${BROWSER}: Generate New Email from the menu creates and fills a fresh address`, async () => {
  const { page } = await signupPage({ legacyDemo: true });
  await press(page, { ...FIELD_ICONS, nth: 0 });
  await press(page, button('Generate New Email'));
  const address = await until(
    () => page.value('#email'),
    (text) => text.includes('@'),
    'a new address',
    15_000
  );
  expect(address).not.toBe('demo.user@example.com');
  expect(address).toMatch(/@example\.com$/);
});
