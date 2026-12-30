/**
 * scripts/e2e/e2e-firefox.ts
 *
 * Firefox E2E smoke suite for the AltBox extension, driven with
 * Selenium WebDriver (Marionette/geckodriver).
 *
 * Why Selenium instead of Playwright?
 *   Playwright cannot load Firefox add-ons (extensions work only in its
 *   Chromium builds), so Firefox coverage uses the officially supported
 *   WebDriver path: geckodriver + driver.installAddon().
 *
 * What this covers in a native Firefox session:
 *   1. The unmodified build installs and its content script injects into a real web page -
 *      the MV3 manifest, background script, optional website access and content-script
 *      injection work in Firefox (asserted via the real in-field control's
 *      data-oc-pad-end padding reservation; host identifiers are randomized).
 *   2. The "autofill-form" command (the built manifest's shortcut) runs the full background ->
 *      content-script pipeline and fills the seeded email, names and matching
 *      password fields. An unchanged page cannot pass this assertion.
 *   3. Popup/app/sidepanel document mounts and the real storage-backed runtime
 *      handler, reached through Firefox's privileged UI navigation.
 *   4. A saved login stays readable after the background is stopped and the encryption key
 *      has moved out of storage.local; a listed sender's code reaches the clipboard (through
 *      demo mail, from the settings page); removing website access stops injection and
 *      granting it again restores it.
 *   5. A code is filled by the wait panel, and without it only on an opted-in site. The code
 *      is sent with the background's message from an extension page. Mail fetching and remote
 *      images are covered by `extension/tests/cross-browser/mail.cross.ts`.
 *   Remaining limitations:
 *     - Firefox WebDriver forbids
 *       navigating to moz-extension:// URLs ("Navigation ... is not allowed
 *       in this context") through the ordinary content WebDriver session;
 *       this dedicated runner enables UI automation in its temporary profile.
 *       The build is installed as it is. Website access is requested by a real
 *       click with Firefox's prompt switched off, so the prompt itself is not
 *       covered, and storage is seeded from an extension page after install.
 *       Deep shared workflows run in the engine-preview matrix.
 *
 * Prerequisites:
 *   - network for Selenium Manager (auto-downloads geckodriver AND Firefox
 *     into ~/.cache/selenium if not installed)
 *   - `bun run build:firefox` (the script builds it automatically when the
 *     build is missing or stale relative to sources - mtime-based, see
 *     check-stale-builds.ts)
 *   - the demo server on :5174 (the script starts it automatically;
 *     FIREFOX_E2E_PORT overrides it without borrowing the shared matrix server)
 *
 * Run: bun run test:e2e:firefox
 * Optional: FIREFOX_E2E_BINARY selects an installed executable (never its
 * personal profile); FIREFOX_E2E_OUTPUT_DIR isolates screenshots and results.
 * An existing Playwright Firefox installation can supply the binary via
 * PLAYWRIGHT_BROWSERS_PATH when the Selenium cache is unavailable.
 */

import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { firefox as playwrightFirefox } from '@playwright/test';
import type { WebDriver, WebElement } from 'selenium-webdriver';
import { Builder, Key } from 'selenium-webdriver';
import type { Driver as FirefoxDriver } from 'selenium-webdriver/firefox.js';
import { Options, ServiceBuilder } from 'selenium-webdriver/firefox.js';
import { demoSeedStorage } from '../../extension/tests/e2e/seed';
import { staleness } from '../checks/check-stale-builds';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ROOT_DIR = path.resolve(__dirname, '../../extension');
const FIREFOX_BUILD_DIR = path.resolve(ROOT_DIR, '.output', 'firefox-mv3');
const EVIDENCE_DIR = path.resolve(
  ROOT_DIR,
  process.env.FIREFOX_E2E_OUTPUT_DIR || '.wxt/e2e-firefox'
);
const DEMO_PORT = Number(process.env.FIREFOX_E2E_PORT || '5174');
if (!Number.isInteger(DEMO_PORT) || DEMO_PORT < 1 || DEMO_PORT > 65535) {
  throw new Error('FIREFOX_E2E_PORT must be an integer between 1 and 65535');
}
const DEMO_URL = `http://localhost:${DEMO_PORT}/demo/signup-checkout.html`;

async function captureScreenshot(driver: WebDriver, name: string): Promise<void> {
  if (process.env.E2E_SCREENSHOTS === 'off') return;
  await Bun.write(
    path.join(EVIDENCE_DIR, name),
    Buffer.from(await driver.takeScreenshot(), 'base64')
  );
}

// ── helpers ─────────────────────────────────────────────────────────────────

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Poll `fn` (an executeScript-style check) until truthy or timeout. */
async function waitFor(
  fn: () => Promise<unknown>,
  label: string,
  timeoutMs = 15_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      if (await fn()) return;
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for: ${label}${lastError ? ` (last error: ${String(lastError)})` : ''}`
  );
}

/** Use the workflow's Firefox artifact in CI, or refresh the local build on demand. */
async function ensureFirefoxBuild(): Promise<void> {
  const manifest = Bun.file(path.join(FIREFOX_BUILD_DIR, 'manifest.json'));
  if (process.env.FIREFOX_E2E_PREBUILT === '1') {
    // The producer checked freshness before upload. A different checkout's
    // file timestamps cannot establish freshness for the downloaded artifact.
    assert(await manifest.exists(), `Prebuilt Firefox manifest missing: ${manifest.name}`);
    console.log('Using the prebuilt Firefox extension');
    return;
  }

  const status = staleness(ROOT_DIR, 'firefox');
  if (status.fresh) return;
  const missing = !(await manifest.exists());
  console.log(
    `${missing ? 'Firefox build missing' : 'Firefox build is stale'} - ` +
      'running wxt build --browser firefox…'
  );
  const proc = Bun.spawn([process.execPath, 'x', 'wxt', 'build', '--browser', 'firefox'], {
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const exit = await proc.exited;
  if (exit !== 0) {
    throw new Error(`wxt build --browser firefox failed (exit ${exit ?? 'interrupted'})`);
  }
}

/** Opens an extension page through Firefox's privileged UI, using this profile's address for it. */
async function openExtensionPage(driver: WebDriver, page: string): Promise<void> {
  const firefox = driver as FirefoxDriver;
  await firefox.setContext('chrome');
  try {
    await driver.executeScript(`
        const ids = JSON.parse(Services.prefs.getStringPref('extensions.webextensions.uuids'));
        const uuid = ids['1click-temp-mail@unarchive.tech'];
        if (!uuid) throw new Error('Installed Firefox extension UUID missing');
        gBrowser.selectedBrowser.loadURI(Services.io.newURI('moz-extension://' + uuid + ${JSON.stringify(`/${page}`)}), {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
      `);
  } finally {
    await firefox.setContext('content');
  }
}

/**
 * Asks for website access with a real click on a button added to the open extension page;
 * permissions.request is refused without one.
 */
async function grantWebsiteAccess(driver: WebDriver): Promise<void> {
  await driver.executeScript(
    `const button = document.createElement('button');
     button.id = 'e2e-grant-access';
     button.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647;width:80px;height:30px';
     button.onclick = () => browser.permissions.request({ origins: ['<all_urls>'] });
     document.body.append(button);`
  );
  // The types omit findElement.
  const page = driver as unknown as {
    findElement(locator: { css: string }): Promise<{ click(): Promise<void> }>;
  };
  await (await page.findElement({ css: '#e2e-grant-access' })).click();
  await waitFor(
    () => driver.executeScript("return browser.permissions.contains({ origins: ['<all_urls>'] })"),
    'website access granted'
  );
}

/**
 * Sets up the installed, unmodified build the way a user would reach it: website access is
 * granted by a real click (Firefox's prompt is switched off in this profile), then the demo
 * data is written to the extension's storage.
 */
async function prepareExtension(driver: WebDriver): Promise<void> {
  await openExtensionPage(driver, 'popup.html');
  await waitFor(
    () =>
      driver.executeScript(
        "return location.protocol === 'moz-extension:' && !!document.querySelector('#app')"
      ),
    'popup for test setup'
  );
  await grantWebsiteAccess(driver);
  await driver.executeScript('return browser.storage.local.set(arguments[0])', {
    ...demoSeedStorage(),
    smartAutofillSettings: {
      dryRunPreview: false,
      humanLikeFilling: false,
      humanLikeTiming: false,
    },
  });
  // Leave the page, so the first check cannot read this copy while it is being replaced.
  await driver.get('about:blank');
}

/** Skip interrupted or in-place updates that left a Firefox executable without its resources. */
function findCachedFirefoxBinary(): string | undefined {
  const cacheRoot = path.join(homedir(), '.cache', 'selenium', 'firefox');
  if (!existsSync(cacheRoot)) return undefined;
  const binary = process.platform === 'win32' ? 'firefox.exe' : 'firefox';
  const versions: Array<{ version: string; binary: string }> = [];
  for (const platformDir of readdirSync(cacheRoot, { withFileTypes: true })) {
    if (!platformDir.isDirectory()) continue;
    const platformPath = path.join(cacheRoot, platformDir.name);
    for (const versionDir of readdirSync(platformPath, { withFileTypes: true })) {
      if (!versionDir.isDirectory()) continue;
      const directory = path.join(platformPath, versionDir.name);
      const executable = path.join(directory, binary);
      if (!existsSync(executable)) continue;
      if (
        !existsSync(path.join(directory, 'omni.ja')) ||
        !existsSync(path.join(directory, 'browser', 'omni.ja'))
      ) {
        console.warn(`Skipping incomplete Firefox installation: ${directory}`);
        continue;
      }
      versions.push({ version: versionDir.name, binary: executable });
    }
  }
  if (versions.length === 0) return undefined;
  versions.sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
  return versions[versions.length - 1].binary;
}

/** Use a separate port so a finishing matrix run cannot kill this fixture. */
async function ensureDemoServer(): Promise<ReturnType<typeof Bun.spawn> | null> {
  for (let i = 0; i < 10; i++) {
    try {
      const res = await fetch(DEMO_URL);
      if (res.ok) return null;
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  console.log('Starting demo server (scripts/generate/demo-server.ts)…');
  const child = Bun.spawn([process.execPath, '../scripts/generate/demo-server.ts'], {
    env: { ...process.env, DEMO_PORT: String(DEMO_PORT) },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(DEMO_URL);
      if (res.ok) return child;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  child.kill();
  throw new Error(`Demo server did not start on http://localhost:${DEMO_PORT}`);
}

// ── tests ───────────────────────────────────────────────────────────────────

async function testAddonLoadsAndInjects(driver: WebDriver): Promise<void> {
  console.log('  • add-on installs and content script injects on the demo page…');
  await driver.get(DEMO_URL);

  // The host is intentionally randomized. The real in-field control reserves
  // padding on the input; do not require a removed fingerprinting marker.
  await waitFor(
    () =>
      driver.executeScript(
        "return (document.querySelector('#email')?.hasAttribute('data-oc-pad-end') ?? false)"
      ),
    'in-field icon injection trace on #email'
  );
}

async function testNativeShell(
  driver: WebDriver,
  shell: 'popup' | 'app' | 'sidepanel',
  search = ''
): Promise<void> {
  console.log(`  • native ${shell} document mounts and reads seeded storage…`);
  await openExtensionPage(driver, `${shell}.html${search}`);
  await waitFor(
    () =>
      driver.executeScript(
        `return location.protocol === 'moz-extension:' && location.pathname === '/${shell}.html' && document.readyState === 'complete' && !!document.querySelector('#app nav, #app footer')`
      ),
    `native ${shell} shell controls`
  );
  // executeScript awaits this Promise, exercising Firefox's real runtime API.
  const valid = await driver.executeScript(
    "return browser.runtime.sendMessage({ type: 'getAddresses' }).then(result => result.success === true && result.addresses.some(address => address.address === 'demo.user@example.com'))"
  );
  assert(valid, `Native ${shell} could not read the seeded address through the background`);
  await captureScreenshot(driver, `${shell}.png`);
}

async function testNativeAutomationPreview(driver: WebDriver): Promise<void> {
  const key = 'demo.user@example.com_demo-seed-1';
  await driver.executeScript(
    `const now = Date.now();
     return Promise.all([
       browser.storage.local.set({
         mailboxRules: [{
           id: 'native-remove-review', name: 'Remove review', enabled: true,
           field: 'senderDomain', contains: 'github.com', label: 'Review',
           labelOperation: 'remove', createdAt: now, updatedAt: now,
         }],
         emailLabels: { [${JSON.stringify(key)}]: ['Review', 'Keep'] },
       }),
       browser.storage.session.set({ automationActiveTab: 'mailbox' }),
     ]);`
  );
  await testNativeShell(driver, 'popup', '?view=automation');
  await driver.executeScript(
    "[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Skip tour')?.click();"
  );
  const previewButton = () =>
    driver.executeScript(
      `return document.querySelector('#rule-row-native-remove-review button[aria-label^="Apply to stored mail"]');`
    );
  await waitFor(previewButton, 'rule preview');
  await waitFor(
    () =>
      driver.executeScript(`
        const skip = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Skip tour');
        if (skip) skip.click();
        const button = document.querySelector('#rule-row-native-remove-review button[aria-label^="Apply to stored mail"]');
        if (!button) return false;
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return hit === button || button.contains(hit);
      `),
    'unobscured rule preview'
  );
  await ((await previewButton()) as WebElement).click();
  await waitFor(
    () => driver.executeScript("return document.body.innerText.includes('Review, Keep → Keep')"),
    'before-and-after label memberships'
  );
  const readLabels = () =>
    driver.executeScript(
      `return browser.storage.local.get('emailLabels').then(data => data.emailLabels?.[${JSON.stringify(key)}]?.join(','));`
    );
  assert((await readLabels()) === 'Review,Keep', 'Preview changed label memberships');
  const applyButton = (await driver.executeScript(
    `return [...document.querySelectorAll('[role="dialog"] button')].find(button => button.textContent.trim() === 'Apply');`
  )) as WebElement | null;
  assert(applyButton, 'Preview did not offer Apply');
  await applyButton.click();
  await waitFor(async () => (await readLabels()) === 'Keep', 'label removal after Apply');
}

async function testAutofillCommandPipeline(driver: WebDriver): Promise<void> {
  const manifest = await Bun.file(path.join(FIREFOX_BUILD_DIR, 'manifest.json')).json();
  const suggested = manifest.commands?.['autofill-form']?.suggested_key;
  const platform =
    process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux';
  const shortcut =
    typeof suggested === 'string' ? suggested : suggested?.[platform] || suggested?.default;
  assert(typeof shortcut === 'string', 'Built manifest has no autofill shortcut');
  const match = /^Alt\+Shift\+([A-Z])$/.exec(shortcut);
  assert(match, `Unsupported autofill shortcut in the native runner: ${shortcut}`);
  const letter = match[1];
  console.log(`  • ${shortcut} command runs the background → content pipeline…`);
  // Content WebDriver input does not dispatch browser-owned shortcuts. Send
  // the real key sequence to the dedicated Firefox UI, then resume page checks.
  const firefox = driver as FirefoxDriver;
  await firefox.setContext('chrome');
  try {
    const bindings = await driver.executeScript(
      "return Array.from(document.querySelectorAll('keyset[id^=\"ext-keyset-id-\"] key')).map(key => ({ key: key.getAttribute('key'), keycode: key.getAttribute('keycode'), modifiers: key.getAttribute('modifiers') }))"
    );
    console.log('Native Firefox registered extension shortcuts:', bindings);
    assert(
      Array.isArray(bindings) &&
        bindings.some(
          (binding) =>
            binding.key === letter && binding.modifiers?.split(',').sort().join(',') === 'alt,shift'
        ),
      `Firefox did not register the built manifest's shortcut: ${shortcut}`
    );
    await driver.executeScript('window.focus();');
    await driver
      .actions()
      .keyDown(Key.ALT)
      .keyDown(Key.SHIFT)
      .sendKeys(letter)
      .keyUp(Key.SHIFT)
      .keyUp(Key.ALT)
      .perform();
  } finally {
    await firefox.setContext('content');
  }

  // Assert actual form output. An unchanged page after a failed command cannot pass.
  await waitFor(
    () =>
      driver.executeScript(
        "return document.querySelector('#email')?.value === 'demo.user@example.com'"
      ),
    'command filled the seeded address'
  );
  const filled = await driver.executeScript(
    "return !!document.querySelector('#fn')?.value && !!document.querySelector('#ln')?.value && !!document.querySelector('#pw')?.value && document.querySelector('#pw')?.value === document.querySelector('#pw2')?.value"
  );
  assert(filled, 'Autofill command did not fill names and matching password fields');
}

const FIND_CONTENT_HOST =
  "return Array.from(document.body.children).find(element => element.style.position === 'fixed' && element.style.width === '0px' && element.style.height === '0px')";

/**
 * Says what was on screen when the Autofill All click did not fill the form: whether the click
 * arrived, what is at that point now, where the controls are and which fields are still empty.
 * Field values are reported as present or missing only. It never throws, so it cannot hide the
 * failure it describes.
 */
async function reportAutofillControlFailure(
  driver: WebDriver,
  point: { x: number; y: number }
): Promise<void> {
  try {
    console.error(
      'Autofill All page state:',
      await driver.executeScript(
        `const [x, y] = arguments;
         const at = document.elementFromPoint(x, y);
         return JSON.stringify({
           clickedAt: [x, y],
           clicksSeen: window.__e2eClicks,
           nowAtPoint: at ? at.tagName + (at.id ? '#' + at.id : '') + ' ' + (at.getAttribute('style') || '').slice(0, 80) : null,
           viewport: [innerWidth, innerHeight, scrollX, scrollY],
           filled: Object.fromEntries(['email', 'fn', 'ln', 'pw', 'pw2'].map(id => [id, !!document.getElementById(id)?.value])),
         });`,
        point.x,
        point.y
      )
    );
    const host = (await driver.executeScript(FIND_CONTENT_HOST)) as WebElement | null;
    if (!host) {
      console.error('Autofill All controls: the extension host is no longer on the page');
      return;
    }
    // Shadow roots have findElements at run time; selenium-webdriver's types omit it.
    const root = (await host.getShadowRoot()) as unknown as {
      findElements(locator: { css: string }): Promise<WebElement[]>;
    };
    for (const element of await root.findElements({
      css: 'button, [role="tooltip"], [class*="tooltip"], [class*="chip"], [class*="popup"]',
    })) {
      console.error(
        'Autofill All control:',
        await driver.executeScript(
          `const element = arguments[0];
           const { x, y, width, height } = element.getBoundingClientRect();
           return JSON.stringify({
             name: element.title || element.className,
             text: (element.textContent || '').trim().slice(0, 80),
             rect: [Math.round(x), Math.round(y), Math.round(width), Math.round(height)],
             disabled: !!element.disabled,
           });`,
          element
        )
      );
    }
  } catch (error) {
    console.error('Autofill All diagnostics failed:', error);
  }
}

/** Clicks one of the extension's own buttons on the page, with real pointer input. */
async function clickContentButton(
  driver: WebDriver,
  title: string
): Promise<{ x: number; y: number }> {
  let rect: Awaited<ReturnType<WebElement['getRect']>> | undefined;
  // The button exists at the page's top-left corner before it is moved beside the form, so a
  // position counts only once it is away from that corner and the same on two readings.
  let previous = '';
  await waitFor(async () => {
    const host = (await driver.executeScript(FIND_CONTENT_HOST)) as WebElement | null;
    if (!host) return false;
    // The startup scan can replace the control between two WebDriver calls.
    const root = await host.getShadowRoot();
    const button = await root.findElement({ css: `button[title="${title}"]` });
    rect = (await driver.executeScript(
      `const { x, y, width, height } = arguments[0].getBoundingClientRect();
       return { x, y, width, height };`,
      button
    )) as Awaited<ReturnType<WebElement['getRect']>>;
    const position = `${rect.x},${rect.y},${rect.width},${rect.height}`;
    const settled = position === previous;
    previous = position;
    return settled && rect.width > 0 && rect.height > 0 && (rect.x > 0 || rect.y > 0);
  }, `native ${title} control`);
  assert(rect, `Native ${title} control was not found`);
  // Firefox's element-click precheck retargets closed-root hit tests to the
  // host and calls it an obstruction. Use real viewport pointer input instead;
  // the filled-field assertions still fail if anything actually covers it.
  const point = {
    x: Math.round(rect.x + rect.width / 2),
    y: Math.round(rect.y + rect.height / 2),
  };
  await driver
    .actions()
    .move({ origin: 'viewport', ...point })
    .click()
    .perform();
  return point;
}

async function testNativeAutofillControl(driver: WebDriver): Promise<void> {
  console.log('  • native closed-root Autofill All control fills the real signup page…');
  await testAddonLoadsAndInjects(driver);
  // Recorded before the button is measured, so nothing is added between measuring and clicking.
  await driver.executeScript(
    `window.__e2eClicks = [];
     window.addEventListener('click', event => window.__e2eClicks.push({ target: event.target.tagName, trusted: event.isTrusted, x: event.clientX, y: event.clientY }), true);`
  );
  const point = await clickContentButton(driver, 'Autofill all fields');
  try {
    await waitFor(
      () =>
        driver.executeScript(
          "return document.querySelector('#email')?.value === 'demo.user@example.com' && !!document.querySelector('#fn')?.value && !!document.querySelector('#ln')?.value && !!document.querySelector('#pw')?.value && document.querySelector('#pw')?.value === document.querySelector('#pw2')?.value"
        ),
      'native Autofill All filled the seeded email, names and matching passwords'
    );
  } catch (error) {
    await reportAutofillControlFailure(driver, point);
    throw error;
  }
}

/** Opens an extension page and waits until it, not the page before it, is on screen. */
async function openReadyExtensionPage(driver: WebDriver, page: string): Promise<void> {
  // Leaving first means an earlier extension page cannot pass for the new one.
  await driver.get('about:blank');
  await openExtensionPage(driver, page);
  await waitFor(
    () =>
      driver.executeScript(
        "return location.protocol === 'moz-extension:' && document.readyState === 'complete' && !!document.querySelector('#app')"
      ),
    `${page} ready`
  );
}

/** Stops the background page the way Firefox does when it has been idle. */
async function suspendBackground(driver: WebDriver): Promise<void> {
  const firefox = driver as FirefoxDriver;
  await firefox.setContext('chrome');
  try {
    // Firefox keeps a busy background running, so ask again until it has stopped.
    await waitFor(
      () =>
        driver.executeScript(
          `const { extension } = WebExtensionPolicy.getByID('1click-temp-mail@unarchive.tech');
           return extension.terminateBackground().then(() => extension.backgroundState === 'stopped');`
        ),
      'background stopped',
      30_000
    );
  } finally {
    await firefox.setContext('content');
  }
}

/** The key leaves storage.local, and a saved login is still readable after a background restart. */
async function testSavedLoginSurvivesRestart(driver: WebDriver): Promise<void> {
  console.log('  • encryption key is moved away and a saved login survives a background restart…');
  await openReadyExtensionPage(driver, 'popup.html');
  const password = 'e2e-Saved-Login-1!';
  const saved = await driver.executeScript(
    `return browser.runtime.sendMessage({
       type: 'saveLoginCredential',
       credential: { id: 'e2e-login', domain: 'login.example.com', email: 'demo.user@example.com',
                     username: 'demo.user', password: arguments[0], createdAt: Date.now() },
       password: arguments[0],
     }).then(result => result.success === true);`,
    password
  );
  assert(saved, 'The login was not saved');
  await waitFor(
    () =>
      driver.executeScript(
        `return browser.storage.local.get(['1click_master_encryption_key', 'standard_key_moved'])
           .then(data => !data['1click_master_encryption_key'] && data.standard_key_moved === true);`
      ),
    'encryption key moved out of storage.local'
  );
  const stored = await driver.executeScript(
    "return browser.storage.local.get('loginInfo').then(data => JSON.stringify(data.loginInfo));"
  );
  assert(!String(stored).includes(password), 'The password is stored as plain text');
  // Without the session copy the background has to read the key from its own database.
  await driver.executeScript(
    "return browser.storage.session.remove('1click_master_encryption_key');"
  );
  await suspendBackground(driver);
  const read = await driver.executeScript(
    `return browser.runtime.sendMessage({ type: 'findSiteReplay', domain: 'login.example.com' })
       .then(result => result.credential?.password);`
  );
  assert(read === password, 'The saved password could not be read after the restart');
}

async function testOtpAutoCopy(driver: WebDriver): Promise<void> {
  console.log('  • a one-time code from a listed sender is copied to the clipboard…');
  // Settings reads demo mode when it opens. Index 0 is the GitHub message, code 482901.
  await openReadyExtensionPage(driver, 'popup.html');
  await driver.executeScript(
    `return browser.storage.local.set({
       demoMode: true, demoReceiveIndex: 0, otpAutoCopyList: ['github.com'],
     });`
  );
  await openReadyExtensionPage(driver, 'app.html?view=settings');
  await driver.executeScript("return navigator.clipboard.writeText('');");
  await waitFor(
    () =>
      driver.executeScript(
        `const skip = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Skip tour');
         if (skip) skip.click();
         const button = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Simulate new mail');
         button?.click();
         return !!button;`
      ),
    'demo mail button'
  );
  await waitFor(
    () => driver.executeScript("return navigator.clipboard.readText().then(t => t === '482901')"),
    'the code on the clipboard'
  );
  await driver.executeScript('return browser.storage.local.set({ demoMode: false });');
}

/** Removing website access stops the content script; granting it again brings it back. */
async function testWebsiteAccessRemoval(driver: WebDriver): Promise<void> {
  console.log('  • removing and restoring website access stops and restarts injection…');
  await openReadyExtensionPage(driver, 'popup.html');
  await driver.executeScript("return browser.permissions.remove({ origins: ['<all_urls>'] });");
  await waitFor(
    () =>
      driver.executeScript(
        'return browser.scripting.getRegisteredContentScripts().then(scripts => scripts.length === 0)'
      ),
    'website scripts unregistered'
  );
  await driver.get(DEMO_URL);
  await sleep(3000);
  const injected = await driver.executeScript(
    "return document.querySelector('#email')?.hasAttribute('data-oc-pad-end') ?? false"
  );
  assert(!injected, 'The content script still ran without website access');
  await openReadyExtensionPage(driver, 'popup.html');
  await grantWebsiteAccess(driver);
  await testAddonLoadsAndInjects(driver);
}

const addOtpField = `const input = document.createElement('input');
  input.id = 'e2e-otp';
  input.autocomplete = 'one-time-code';
  input.maxLength = 6;
  document.body.prepend(input);`;

/**
 * Sends a code to the demo page's content script from an extension page in a second tab, using
 * the message the background sends when mail with a code arrives. Returns the script's answer.
 */
async function sendCodeToDemoTab(driver: WebDriver, otp: string): Promise<string> {
  // selenium-webdriver's types omit the tab methods.
  const tabs = driver as unknown as {
    getWindowHandle(): Promise<string>;
    close(): Promise<void>;
    switchTo(): {
      newWindow(type: 'tab'): Promise<void>;
      window(handle: string): Promise<void>;
    };
  };
  const demoTab = await tabs.getWindowHandle();
  await tabs.switchTo().newWindow('tab');
  try {
    await openReadyExtensionPage(driver, 'popup.html');
    return String(
      await driver.executeScript(
        `const [url, otp] = arguments;
         return browser.tabs.query({}).then(tabs => browser.tabs.sendMessage(
           tabs.find(tab => tab.url === url).id,
           { type: 'fillOTP', otp, sender: 'codes@localhost', recipient: 'demo.user@example.com' }
         )).then(answer => JSON.stringify(answer));`,
        DEMO_URL,
        otp
      )
    );
  } finally {
    await tabs.close();
    await tabs.switchTo().window(demoTab);
  }
}

async function waitForCodeField(driver: WebDriver, otp: string): Promise<void> {
  await waitFor(
    () =>
      driver.executeScript(
        "return document.querySelector('#e2e-otp')?.value === arguments[0]",
        otp
      ),
    'the code in the page field'
  );
}

/** The panel opened from the page's OTP button fills a code that arrives while it waits. */
async function testWaitForCodePanel(driver: WebDriver): Promise<void> {
  console.log('  • the wait-for-code panel fills a code that arrives while it is open…');
  await testNativeAutofillControl(driver);
  await driver.executeScript(addOtpField);
  await clickContentButton(driver, 'Wait for OTP');
  await sleep(500);
  const answer = await sendCodeToDemoTab(driver, '314159');
  assert(answer.includes('"handled":true'), `The panel did not take the code: ${answer}`);
  await waitForCodeField(driver, '314159');
}

/** Without a panel, a code is filled only on a site that opted in. */
async function testCodeFilling(driver: WebDriver): Promise<void> {
  console.log('  • a code is filled into the page only after the site opts in…');
  const load = async (optIn: string[]) => {
    await openReadyExtensionPage(driver, 'popup.html');
    await driver.executeScript(
      'return browser.storage.local.set({ otpOptInList: arguments[0] })',
      optIn
    );
    await testAddonLoadsAndInjects(driver);
    await driver.executeScript(addOtpField);
  };
  await load([]);
  const refused = await sendCodeToDemoTab(driver, '271828');
  assert(refused.includes('not_opted_in'), `Expected a refusal, got: ${refused}`);
  assert(
    !(await driver.executeScript("return document.querySelector('#e2e-otp').value")),
    'A code was filled on a site that had not opted in'
  );
  await load(['localhost']);
  const answer = await sendCodeToDemoTab(driver, '271828');
  assert(answer.includes('"handled":true'), `The code was not filled: ${answer}`);
  await waitForCodeField(driver, '271828');
}

// ── main ────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  await ensureFirefoxBuild();

  const demoServer = await ensureDemoServer();
  let driver: Awaited<ReturnType<Builder['build']>> | null = null;
  const checks: Array<{ name: string; status: 'passed' | 'failed'; error?: string }> = [];
  let fatalError: string | undefined;
  let browserVersion: string | undefined;
  const installedPlaywrightFirefox = playwrightFirefox.executablePath();
  const binary =
    process.env.FIREFOX_E2E_BINARY ||
    findCachedFirefoxBinary() ||
    (existsSync(installedPlaywrightFirefox) ? installedPlaywrightFirefox : undefined);
  try {
    if (binary) {
      console.log(`Launching Firefox (headed) - using binary ${binary}…`);
    } else {
      console.log('Launching Firefox (headed)…');
    }
    // UI context is enabled only in this disposable test browser/profile.
    const profileRoot = path.join(EVIDENCE_DIR, 'profiles');
    mkdirSync(profileRoot, { recursive: true });
    const service = new ServiceBuilder().addArguments(
      '--allow-system-access',
      '--profile-root',
      profileRoot
    );
    const builder = new Builder().forBrowser('firefox').setFirefoxService(service);
    const options = new Options();
    // A test cannot answer the permission prompt; prepareExtension still clicks to request.
    // selenium-webdriver's types omit setPreference.
    (options as unknown as { setPreference(name: string, value: boolean): void }).setPreference(
      'extensions.webextOptionalPermissionPrompts',
      false
    );
    if (binary) options.setBinary(binary);
    builder.setFirefoxOptions(options);
    driver = await builder.build();
    browserVersion = String((await driver.getCapabilities()).get('browserVersion'));
    console.log(`Native Firefox version: ${browserVersion}`);
    await (driver as unknown as FirefoxDriver).installAddon(FIREFOX_BUILD_DIR, true);
    console.log('Add-on installed (temporary, unmodified build)');
    await prepareExtension(driver);

    const activeDriver = driver;
    const check = async (name: string, run: () => Promise<void>) => {
      try {
        await run();
        checks.push({ name, status: 'passed' });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        checks.push({ name, status: 'failed', error: message });
        console.error(`Native Firefox ${name} failed: ${message}`);
        try {
          await captureScreenshot(activeDriver, `failure-${name}.png`);
        } catch (captureError) {
          console.error('Native Firefox failure capture failed:', captureError);
        }
      }
    };
    for (const shell of ['popup', 'app', 'sidepanel'] as const) {
      await check(shell, () => testNativeShell(activeDriver, shell));
    }
    await check('automation-preview', () => testNativeAutomationPreview(activeDriver));
    await check('content-injection', () => testAddonLoadsAndInjects(activeDriver));
    await check('autofill-shortcut', () => testAutofillCommandPipeline(activeDriver));
    await check('autofill-control', () => testNativeAutofillControl(activeDriver));
    await check('saved-login-restart', () => testSavedLoginSurvivesRestart(activeDriver));
    await check('otp-auto-copy', () => testOtpAutoCopy(activeDriver));
    await check('website-access', () => testWebsiteAccessRemoval(activeDriver));
    await check('code-wait-panel', () => testWaitForCodePanel(activeDriver));
    await check('code-filling', () => testCodeFilling(activeDriver));
    const failures = checks.filter((result) => result.status === 'failed');
    if (failures.length) throw new Error(`${failures.length} native Firefox checks failed`);

    console.log('\n✓ Firefox e2e suite passed');
  } catch (error) {
    fatalError = error instanceof Error ? error.message : String(error);
    if (driver) {
      try {
        // Demo data only. Report presence, never generated passwords or secrets.
        console.error(
          'Final native Firefox form state:',
          await driver.executeScript(
            "return { emailFilled: !!document.querySelector('#email')?.value, firstNameFilled: !!document.querySelector('#fn')?.value, lastNameFilled: !!document.querySelector('#ln')?.value, passwordFilled: !!document.querySelector('#pw')?.value, focused: document.hasFocus() }"
          )
        );
        await captureScreenshot(driver, 'failure.png');
      } catch (captureError) {
        console.error('Native Firefox failure capture failed:', captureError);
      }
    }
    throw error;
  } finally {
    try {
      await Bun.write(
        path.join(EVIDENCE_DIR, 'coverage.json'),
        JSON.stringify(
          {
            lane: 'native-firefox',
            browserVersion,
            binary: binary || 'selenium-manager',
            fullScenarioParity: false,
            status: fatalError ? 'failed' : 'passed',
            fatalError,
            checks,
          },
          null,
          2
        )
      );
    } finally {
      try {
        await driver?.quit();
      } catch {
        /* ignore */
      }
      try {
        demoServer?.kill();
      } catch {
        /* ignore */
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error('\n✗ Firefox e2e suite failed:', error instanceof Error ? error.message : error);
  console.error(
    'Prerequisites: network for Selenium Manager (auto-downloads Firefox + geckodriver),\n' +
      '  and `bun run build:firefox` (the script rebuilds automatically when stale).'
  );
  process.exitCode = 1;
});
