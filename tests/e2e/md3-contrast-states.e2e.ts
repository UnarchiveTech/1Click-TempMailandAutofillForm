import { writeFile } from 'node:fs/promises';
import { generateThemeColors } from '../../src/utils/theme/theme-generator';
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

// Representative seeds exercise saturated, neutral, light and dark inputs;
// they do not establish contrast for every possible user-selected color.
const seeds = ['#ff0000', '#0000ff', '#808080', '#ffffff', '#000000'];
const levels = [
  ['standard', 0],
  ['medium', 0.5],
  ['high', 1],
] as const;
const pairs = [
  ['on-primary', 'primary'],
  ['on-primary-container', 'primary-container'],
  ['on-secondary', 'secondary'],
  ['on-secondary-container', 'secondary-container'],
  ['on-tertiary', 'tertiary'],
  ['on-tertiary-container', 'tertiary-container'],
  ['on-error', 'error'],
  ['on-error-container', 'error-container'],
  ['on-background', 'background'],
  ['on-surface', 'surface'],
  ['on-surface-variant', 'surface-variant'],
  ['inverse-on-surface', 'inverse-surface'],
  ['on-success', 'success'],
  ['on-warning', 'warning'],
] as const;

test('rendered palette roles and representative interaction states', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  test.setTimeout(180_000);
  const results = [];
  for (const dark of [false, true]) {
    for (const [level, contrast] of levels) {
      for (const seed of [null, ...seeds]) {
        const colors = seed ? await generateThemeColors(seed, dark, contrast) : {};
        const sample = await page.evaluate(
          ({ dark, level, colors, pairs }) => {
            const root = document.documentElement;
            for (const key of Array.from(root.style))
              if (key.startsWith('--md-')) root.style.removeProperty(key);
            root.dataset.theme = `${dark ? 'dark' : 'light'}-${level}`;
            for (const [key, value] of Object.entries(colors)) root.style.setProperty(key, value);
            const style = getComputedStyle(root);
            const parse = (value: string) => {
              const probe = document.createElement('span');
              probe.style.color = value;
              root.append(probe);
              const result = getComputedStyle(probe)
                .color.match(/[\d.]+/g)
                ?.slice(0, 3)
                .map(Number);
              probe.remove();
              if (result?.length !== 3) throw new Error(`Unresolved color ${value}`);
              return result;
            };
            const luminance = (rgb: number[]) => {
              const [r, g, b] = rgb.map((v) => {
                const channel = v / 255;
                return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
              });
              return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            return pairs.map(([fg, bg]) => {
              const foreground = style.getPropertyValue(`--md-${fg}`).trim();
              const background = style.getPropertyValue(`--md-${bg}`).trim();
              const a = luminance(parse(foreground));
              const b = luminance(parse(background));
              return {
                fg,
                bg,
                foreground,
                background,
                ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
              };
            });
          },
          { dark, level, colors, pairs }
        );
        results.push({ dark, level, seed, pairs: sample });
      }
    }
  }
  await writeFile(info.outputPath('palette-roles.json'), JSON.stringify(results, null, 2));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const button = page.locator('#button-qr-code');
  await expect(button).toBeVisible();
  await button.hover();
  const hovered = await button.evaluate((node) => ({
    matches: node.matches(':hover'),
    cursor: getComputedStyle(node).cursor,
  }));
  await button.click();
  const dialog = page.getByRole('dialog').last();
  await expect(dialog).toBeVisible();
  const dialogState = await dialog.evaluate((node) => ({
    modal: node.getAttribute('aria-modal'),
    label: node.getAttribute('aria-label'),
    labelledby: node.getAttribute('aria-labelledby'),
  }));
  const disabled = await page.locator('button:disabled').count();
  await page.keyboard.press('Escape');
  const search = page.locator('#inbox-search-input');
  await page.locator('[data-mailbox-open-search]').click();
  await expect(search).toBeFocused();
  const focused = await search.evaluate((node) => ({
    focused: document.activeElement === node,
    role: node.getAttribute('role'),
  }));
  await writeFile(
    info.outputPath('contrast-states.json'),
    JSON.stringify({ results, focused, hovered, dialogState, disabled }, null, 2)
  );
  expect(results).toHaveLength(36);
  const lowContrast = results.flatMap(({ dark, level, seed, pairs: sample }) =>
    sample
      .filter((pair) => !(pair.ratio >= 4.5))
      .map(
        (pair) =>
          `${dark ? 'dark' : 'light'}-${level} ${seed ?? 'default'} ${pair.fg}/${pair.bg} ${pair.ratio.toFixed(2)}`
      )
  );
  expect(lowContrast).toEqual([]);
  expect(dialogState.modal).toBe('true');
  expect(dialogState.label ?? dialogState.labelledby).toBeTruthy();
  expect(focused.focused).toBe(true);
  expect(hovered.matches).toBe(true);
});
