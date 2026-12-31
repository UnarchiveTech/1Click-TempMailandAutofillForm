/** Ported from the Playwright spec md3-contrast-states (JSON evidence files not ported). */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import { generateThemeColors } from '../../src/utils/theme/theme-generator';
import { run } from './appearance-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(180_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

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
];

function measure({
  theme,
  colors,
  pairs,
}: {
  theme: string;
  colors: Record<string, string>;
  pairs: string[][];
}) {
  const root = document.documentElement;
  for (const key of Array.from(root.style))
    if (key.startsWith('--md-')) root.style.removeProperty(key);
  root.dataset.theme = theme;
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
    const a = luminance(parse(style.getPropertyValue(`--md-${fg}`).trim()));
    const b = luminance(parse(style.getPropertyValue(`--md-${bg}`).trim()));
    return { pair: `${fg}/${bg}`, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
  });
}

test(`${BROWSER}: rendered palette roles keep their contrast`, async () => {
  const page = await open(ext, 'popup.html');
  const low: string[] = [];
  let samples = 0;
  for (const dark of [false, true]) {
    for (const [level, contrast] of levels) {
      for (const seed of [null, ...seeds]) {
        const colors: Record<string, string> = seed
          ? await generateThemeColors(seed, dark, contrast)
          : {};
        const theme = `${dark ? 'dark' : 'light'}-${level}`;
        for (const { pair, ratio } of await run(page, measure, { theme, colors, pairs })) {
          if (!(ratio >= 4.5))
            low.push(`${theme} ${seed ?? 'default'} ${pair} ${ratio.toFixed(2)}`);
        }
        samples++;
      }
    }
  }
  expect(samples).toBe(36);
  expect(low).toEqual([]);
  await page.close();
});

test(`${BROWSER}: hover, dialog and focus states on the mailbox`, async () => {
  const page = await open(ext, 'popup.html?view=mailbox');
  const button = '#button-qr-code';
  await page.expect(button).toBeVisible();
  await page.hover(button);
  expect(
    await page.evaluate<boolean>(`document.querySelector('${button}').matches(':hover')`)
  ).toBe(true);
  await page.click(button, { real: true });
  const dialog = { role: 'dialog', nth: 'last' } as const;
  await page.expect(dialog).toBeVisible();
  const state = await run<{ modal: string | null; named: boolean }>(page, () => {
    const node = [...document.querySelectorAll('[role="dialog"], dialog')]
      .filter((e) => e.getClientRects().length)
      .slice(-1)[0];
    return {
      modal: node?.getAttribute('aria-modal') ?? null,
      named: !!(node?.getAttribute('aria-label') ?? node?.getAttribute('aria-labelledby')),
    };
  });
  expect(state).toEqual({ modal: 'true', named: true });
  await page.keyboard.press('Escape');
  await page.expect({ role: 'dialog' }).toHaveCount(0);
  await page.click('[data-mailbox-open-search]');
  await page.expect('#inbox-search-input').toBeFocused();
  await page.close();
});
