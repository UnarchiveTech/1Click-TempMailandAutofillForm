import type { BrowserContext, Locator, Page, TestInfo } from '@playwright/test';

export const screenshotsEnabled = process.env.E2E_SCREENSHOTS !== 'off';

const docsScreenshots = '**/docs-screenshots.e2e.ts';
export const screenshotSpecs = ['**/avatar-geometry.e2e.ts', docsScreenshots];

export function screenshotTestIgnore(enabled: boolean, skipDocs: boolean): string[] | undefined {
  if (!enabled) return screenshotSpecs;
  return skipDocs ? [docsScreenshots] : undefined;
}

export const ignoredScreenshotSpecs = screenshotTestIgnore(
  screenshotsEnabled,
  process.env.E2E_SKIP_DOCS_SCREENSHOTS === '1'
);

export function suppressScreenshotEvidence(context: BrowserContext, testInfo: TestInfo): void {
  if (screenshotsEnabled) return;
  const suppress: Page['screenshot'] = async (options) => {
    if (!options?.path) throw new Error('This assertion requires screenshots');
    return Buffer.alloc(0);
  };
  const preparePage = (page: Page) => {
    page.screenshot = suppress;
    // Locators share a prototype in this disposable Playwright worker.
    const locators: Pick<Locator, 'screenshot'> = Object.getPrototypeOf(page.locator('html'));
    locators.screenshot = suppress;
  };
  context.pages().forEach(preparePage);
  context.on('page', preparePage);
  const attach = testInfo.attach.bind(testInfo);
  testInfo.attach = async (name, options) => {
    if (!options?.contentType?.startsWith('image/')) await attach(name, options);
  };
}
