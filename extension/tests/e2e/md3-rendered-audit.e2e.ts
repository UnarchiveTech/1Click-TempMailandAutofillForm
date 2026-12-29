import { writeFile } from 'node:fs/promises';
import { ACTIVITY_PAGE_KEYS } from '../../src/features/types/view-types';
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

const themes = [
  'light-standard',
  'light-medium',
  'light-high',
  'dark-standard',
  'dark-medium',
  'dark-high',
];

// Each shell seeds its own browser, so they can run side by side.
test.describe.configure({ mode: 'parallel' });

for (const shell of [
  { file: 'popup.html', width: 360, height: 600 },
  { file: 'sidepanel.html', width: 420, height: 820 },
  { file: 'app.html', width: 1440, height: 900 },
]) {
  test(`${shell.file}: rendered view and theme inventory`, async ({
    extensionPage: page,
    extensionId,
    browserName,
  }, info) => {
    test.setTimeout(480_000);
    await page.setViewportSize({ width: shell.width, height: shell.height });
    const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
    const results: unknown[] = [];
    for (const view of ACTIVITY_PAGE_KEYS) {
      await page.goto(extensionUrl(extensionId, `${shell.file}?view=${view}`), {
        waitUntil: 'domcontentloaded',
      });
      // Handoff runs asynchronously after the shell mounts. Inspecting the
      // first skeleton or the previous mailbox would mislabel the evidence.
      await page.waitForFunction(() => !new URL(location.href).searchParams.has('view'));
      await page.waitForSelector('.view-crossfade');
      // A busy machine can still be showing the loading placeholder here.
      await expect(page.locator('.view-crossfade [aria-busy="true"]')).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      for (const theme of themes) {
        await page.evaluate(async (value) => {
          document.documentElement.dataset.theme = value;
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }, theme);
        const geometry = await page.evaluate(() => {
          const visible = (el: HTMLElement) => {
            const box = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return (
              box.width > 0 &&
              box.height > 0 &&
              style.visibility !== 'hidden' &&
              style.display !== 'none'
            );
          };
          const controls = Array.from(
            document.querySelectorAll<HTMLElement>(
              'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]'
            )
          ).filter(visible);
          const small = controls.filter((el) => {
            const box = el.getBoundingClientRect();
            return box.width < 48 || box.height < 48;
          });
          const nested = controls.filter(
            (el) => !!el.querySelector('button, a[href], input, select, textarea, [role="button"]')
          );
          return {
            viewTextSample:
              document
                .querySelector('.view-crossfade')
                ?.textContent?.trim()
                .replace(/\s+/g, ' ')
                .slice(0, 120) ?? '',
            visibleControls: controls.length,
            smallControls: small.length,
            // WCAG 2.2 AA floor (24px) for button-like controls. The 48px list
            // above is inventory only.
            belowMinimumTarget: controls
              .filter((el) => el.matches('button, [role="button"], [role="tab"]'))
              .filter((el) => {
                const box = el.getBoundingClientRect();
                return box.width < 24 || box.height < 24;
              })
              .map((el) => el.id || el.getAttribute('aria-label') || el.outerHTML.slice(0, 120)),
            smallExamples: small.slice(0, 8).map((el) => ({
              tag: el.tagName,
              id: el.id,
              label: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 60),
              width: Math.round(el.getBoundingClientRect().width),
              height: Math.round(el.getBoundingClientRect().height),
            })),
            nestedControls: nested.map((el) => ({
              tag: el.tagName,
              id: el.id,
              role: el.getAttribute('role'),
              label: el.getAttribute('aria-label'),
            })),
            documentOverflow:
              document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          };
        });
        const roles = ['button', 'link', 'textbox', 'checkbox', 'switch', 'tab', 'combobox'];
        let unnamedRoles: string[];
        if (cdp) {
          const tree = await cdp.send('Accessibility.getFullAXTree');
          unnamedRoles = tree.nodes.flatMap((node) =>
            !node.ignored && roles.includes(node.role?.value) && !node.name?.value
              ? [String(node.role?.value)]
              : []
          );
        } else {
          const snapshot = await page.locator('body').ariaSnapshot();
          const unnamed = new RegExp(`^\\s*- (${roles.join('|')})(?: \\[[^\\]]*\\])*:?(?: .*)?$`);
          unnamedRoles = snapshot.split('\n').flatMap((line) => {
            const match = unnamed.exec(line);
            return match && !line.trimStart().startsWith(`- ${match[1]} "`) ? [match[1]] : [];
          });
        }
        results.push({
          view,
          theme,
          ...geometry,
          unnamedAccessibleNodes: unnamedRoles.length,
          unnamedRoles,
        });
        const where = `${view} ${theme}`;
        expect.soft(geometry.belowMinimumTarget, `${where}: targets under 24px`).toEqual([]);
        expect.soft(geometry.nestedControls, `${where}: nested controls`).toEqual([]);
        expect.soft(unnamedRoles, `${where}: unnamed controls`).toEqual([]);
        expect.soft(geometry.documentOverflow, `${where}: horizontal overflow`).toBe(false);
      }
    }
    await writeFile(info.outputPath('inventory.json'), JSON.stringify(results, null, 2));
    expect(results).toHaveLength(ACTIVITY_PAGE_KEYS.length * themes.length);
    await cdp?.detach();
  });
}
