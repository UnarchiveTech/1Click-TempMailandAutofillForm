/** Ported from md3-rendered-audit: every view in every theme, on each entry page. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import { ACTIVITY_PAGE_KEYS } from '../../src/features/types/view-types';
import { goto, truthy } from './g2-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(480_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const themes = [
  'light-standard',
  'light-medium',
  'light-high',
  'dark-standard',
  'dark-medium',
  'dark-high',
];
const ROLES = ['button', 'link', 'textbox', 'checkbox', 'switch', 'tab', 'combobox'];

interface Geometry {
  belowMinimumTarget: string[];
  nestedControls: unknown[];
  documentOverflow: boolean;
}

/**
 * Firefox has no accessibility-tree call in ExtKitJS, so names are worked out from the DOM
 * there: an approximation of the Playwright snapshot.
 */
const DOM_UNNAMED = `(() => {
  const roleOf = (el) => el.getAttribute('role') ?? ({ BUTTON: 'button', A: el.hasAttribute('href') ? 'link' : null,
    TEXTAREA: 'textbox', SELECT: 'combobox', INPUT: el.type === 'checkbox' ? 'checkbox'
      : ['text', 'email', 'password', 'tel', 'url', ''].includes(el.type) ? 'textbox'
      : ['button', 'submit', 'reset'].includes(el.type) ? 'button' : null })[el.tagName];
  const text = (node) => {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1 || node.getAttribute('aria-hidden') === 'true') return '';
    if (node.getAttribute('aria-label')) return node.getAttribute('aria-label');
    if (node.tagName === 'IMG') return node.alt;
    if (node.tagName === 'svg') return node.querySelector('title')?.textContent ?? '';
    return [...(node.shadowRoot ?? node).childNodes].map(text).join(' ');
  };
  const name = (el) => (el.getAttribute('aria-labelledby')?.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
    || el.getAttribute('aria-label') || [...(el.labels ?? [])].map(text).join(' ')
    || (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) ? (el.type === 'submit' ? el.value : '') : text(el))
    || el.title || el.placeholder || '').trim();
  return [...document.querySelectorAll('button, a, input, select, textarea, [role]')]
    .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !el.closest('[aria-hidden="true"], [inert]'))
    .filter((el) => ${JSON.stringify(ROLES)}.includes(roleOf(el)) && !name(el))
    .map(roleOf);
})()`;

for (const shell of [
  { file: 'popup.html', width: 360, height: 600 },
  { file: 'sidepanel.html', width: 420, height: 820 },
  { file: 'app.html', width: 1440, height: 900 },
]) {
  test(`${BROWSER} ${shell.file}: rendered view and theme inventory`, async () => {
    const page = await open(ext, shell.file, shell);
    const results: unknown[] = [];
    const failures: string[] = [];
    for (const view of ACTIVITY_PAGE_KEYS) {
      await goto(page, `${shell.file}?view=${view}`);
      await truthy(
        page,
        `!!document.querySelector('.view-crossfade') && !document.querySelector('.view-crossfade [aria-busy="true"]')`,
        `${view} to load`
      );
      await page.evaluate('document.fonts.ready.then(() => true)');
      for (const theme of themes) {
        await page.evaluate(
          `new Promise((resolve) => { document.documentElement.dataset.theme = '${theme}'; requestAnimationFrame(() => resolve(true)); })`
        );
        const geometry = await page.evaluate<Geometry>(() => {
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
        let unnamedRoles: string[];
        if (BROWSER === 'chrome') {
          const tree = await page.cdp.send<{
            nodes: { ignored: boolean; role?: { value: string }; name?: { value: string } }[];
          }>('Accessibility.getFullAXTree');
          unnamedRoles = tree.nodes.flatMap((node) =>
            !node.ignored && ROLES.includes(node.role?.value ?? '') && !node.name?.value
              ? [String(node.role?.value)]
              : []
          );
        } else {
          unnamedRoles = await page.evaluate<string[]>(DOM_UNNAMED);
        }
        results.push({ view, theme });
        const where = `${view} ${theme}`;
        if (geometry.belowMinimumTarget.length)
          failures.push(`${where}: targets under 24px ${geometry.belowMinimumTarget}`);
        if (geometry.nestedControls.length)
          failures.push(`${where}: nested controls ${JSON.stringify(geometry.nestedControls)}`);
        if (unnamedRoles.length) failures.push(`${where}: unnamed controls ${unnamedRoles}`);
        if (geometry.documentOverflow) failures.push(`${where}: horizontal overflow`);
      }
    }
    expect(results).toHaveLength(ACTIVITY_PAGE_KEYS.length * themes.length);
    expect(failures).toEqual([]);
    await page.close();
  });
}
