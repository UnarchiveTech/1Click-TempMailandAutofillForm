/**
 * The WebMCP tools on a web page. Ported from the Playwright spec webmcp. WebMCP
 * is a Chrome feature behind flags, so this file launches its own Chrome with
 * them; Firefox has no such surface. Set WEBMCP_REQUIRE_SUPPORT=1 to fail,
 * rather than skip, when the browser does not offer it.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchTestExtension, type TestExtensionHandle, type TestExtensionPage } from 'extkitjs';
import { demoSeedStorage } from '../e2e/seed';
import { BROWSER } from './launch';

setDefaultTimeout(90_000);

const HOST = 'api.guerrillamail.com';
const URL_ = `https://${HOST}/__e2e__/webmcp-signup`;
const TOOLS = [
  'get_active_email',
  'create_temp_email',
  'get_latest_emails',
  'get_latest_otp',
  'get_otp_from',
  'search_emails',
  'list_addresses',
  'get_email',
  'burn_inbox',
];
const CTX = '(document.modelContext ?? navigator.modelContext)';

let ext: TestExtensionHandle;
let page: TestExtensionPage;
let supported = false;

beforeAll(async () => {
  if (BROWSER !== 'chrome') return;
  ext = await launchTestExtension({
    browser: 'chrome',
    rootDir: fileURLToPath(new URL('../..', import.meta.url)),
    outDir: '.output/chrome-mv3',
    grantHostPermissions: true,
    headless: true,
    chromiumArgs: [
      '--enable-experimental-web-platform-features',
      '--enable-features=WebMCPTesting,DevToolsWebMCPSupport',
    ],
  });
  await ext.storage.set({
    ...demoSeedStorage(),
    webmcpSiteDecisions: { [HOST]: 'always' },
    webmcpInboxScopes: { [HOST]: 'demo-inbox-1' },
  });
  const seeder = await ext.openPage('popup.html');
  await seeder.evaluate(`chrome.scripting.registerContentScripts([{ id: 'test-webmcp-host',
    matches: ['https://${HOST}/*'], js: ['content-scripts/webmcp-bridge.js'], runAt: 'document_start' }])`);
  await seeder.close();
  await ext.route(URL_, {
    contentType: 'text/html',
    body: readFileSync(
      new URL('../fixtures/demo-pages/signup-checkout.html', import.meta.url),
      'utf8'
    ),
  });
  page = await ext.openPage(URL_);
  supported = await page.evaluate<boolean>(`!!${CTX}`);
});

afterAll(async () => {
  await ext?.close();
});

function available() {
  if (supported) return true;
  if (process.env.WEBMCP_REQUIRE_SUPPORT === '1') throw new Error('WebMCP is unavailable');
  console.warn('[webmcp] SKIPPED: this Chrome exposes no modelContext');
  return false;
}

const names = () =>
  page.evaluate<string[]>(`(async () => (await ${CTX}.getTools()).map((tool) => tool.name))()`);

async function registered() {
  const deadline = Date.now() + 15_000;
  while ((await names()).length !== TOOLS.length && Date.now() < deadline) await Bun.sleep(200);
  return names();
}

const call = (tool: string, args: object = {}) =>
  page.evaluate(`(async () => {
    const ctx = ${CTX};
    const found = (await ctx.getTools()).find((t) => t.name === '${tool}');
    const args = ${JSON.stringify(args)};
    const out = typeof ctx.executeTool === 'function'
      ? await ctx.executeTool(found, args) : await found.execute(args);
    return typeof out === 'string' ? JSON.parse(out) : out;
  })()`);

test.skipIf(BROWSER !== 'chrome')(`${BROWSER}: registers all 9 WebMCP tools`, async () => {
  if (!available()) return;
  expect((await registered()).sort()).toEqual([...TOOLS].sort());
});

test.skipIf(BROWSER !== 'chrome')(`${BROWSER}: read-only WebMCP tools answer`, async () => {
  if (!available()) return;
  await registered();
  expect(await call('get_active_email')).toMatchObject({ address: 'demo.user@example.com' });
  expect(await call('get_latest_otp')).toMatchObject({ otp: '482901' });
  expect(await call('get_email', { emailId: 'demo-seed-1' })).toMatchObject({
    subject: 'Your verification code',
    address: 'demo.user@example.com',
  });
});
