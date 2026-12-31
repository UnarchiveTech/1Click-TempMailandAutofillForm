/**
 * scripts/e2e/e2e-firefox.ts
 *
 * The one Firefox check that needs Selenium WebDriver (Marionette/geckodriver):
 * the "autofill-form" keyboard shortcut. Browser-owned shortcuts are not
 * dispatched by content input, so the key sequence goes to Firefox's own window.
 * Everything else that runs in real Firefox is in `extension/tests/cross-browser/`.
 *
 * The unmodified build is installed. Website access is requested by a real click
 * with Firefox's prompt switched off, so the prompt itself is not covered, and
 * storage is seeded from an extension page after install.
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
import type { WebDriver } from 'selenium-webdriver';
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
  await driver.get(DEMO_URL);
  // The host is intentionally randomized; the in-field control's padding shows it was injected.
  await waitFor(
    () =>
      driver.executeScript(
        "return (document.querySelector('#email')?.hasAttribute('data-oc-pad-end') ?? false)"
      ),
    'content script injected on the demo page'
  );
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

    try {
      await testAutofillCommandPipeline(driver);
      checks.push({ name: 'autofill-shortcut', status: 'passed' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      checks.push({ name: 'autofill-shortcut', status: 'failed', error: message });
      throw error;
    }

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
