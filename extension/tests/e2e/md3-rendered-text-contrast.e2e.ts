import { writeFile } from 'node:fs/promises';
import { generateThemeColors } from '../../src/utils/theme/theme-generator';
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('sample rendered text contrast across views and seed palettes', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  test.setTimeout(240_000);
  const results = [];
  for (const view of ['mailbox', 'addresses', 'organize', 'settings', 'autofill']) {
    await page.goto(extensionUrl(extensionId, `popup.html?view=${view}`));
    await page.waitForFunction(() => !new URL(location.href).searchParams.has('view'));
    await page.waitForSelector('.view-crossfade');
    await page.addStyleTag({
      content:
        '*, *::before, *::after { transition: none !important; animation: none !important; }',
    });
    for (const dark of [false, true]) {
      for (const seed of [null, '#ff0000', '#0000ff']) {
        const colors = seed ? await generateThemeColors(seed, dark, 0) : {};
        await page.evaluate(
          async ({ dark, colors }) => {
            const root = document.documentElement;
            for (const key of Array.from(root.style))
              if (key.startsWith('--md-')) root.style.removeProperty(key);
            root.dataset.theme = `${dark ? 'dark' : 'light'}-standard`;
            for (const [key, value] of Object.entries(colors)) root.style.setProperty(key, value);
            await new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
            );
          },
          { dark, colors }
        );
        const sample = await page.evaluate(() => {
          const rgba = (color: string): number[] | null => {
            const m =
              /^rgba?\(\s*([\d.]+)[, ]+\s*([\d.]+)[, ]+\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(
                color
              );
            return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ? Number(m[4]) : 1] : null;
          };
          const light = (c: number[]) => {
            const v = c.slice(0, 3).map((x) => {
              const s = x / 255;
              return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
          };
          const findings = [];
          let checked = 0;
          let skipped = 0;
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const text = walker.currentNode.textContent?.trim();
            const el = walker.currentNode.parentElement;
            if (
              !text ||
              !el ||
              el.closest('script,style,[aria-hidden="true"],button:disabled,[aria-disabled="true"]')
            )
              continue;
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            if (
              !rect.width ||
              !rect.height ||
              rect.right <= 0 ||
              rect.bottom <= 0 ||
              rect.left >= innerWidth ||
              rect.top >= innerHeight ||
              style.visibility !== 'visible' ||
              style.display === 'none'
            )
              continue;
            const fg = rgba(style.color);
            const layers: number[][] = [];
            let unsupported = fg?.[3] !== 1;
            for (
              let current: HTMLElement | null = el;
              current && !unsupported;
              current = current.parentElement
            ) {
              const s = getComputedStyle(current);
              if (
                Number(s.opacity) !== 1 ||
                s.backgroundImage !== 'none' ||
                s.filter !== 'none' ||
                s.backdropFilter !== 'none' ||
                s.mixBlendMode !== 'normal'
              ) {
                unsupported = true;
                break;
              }
              const color = rgba(s.backgroundColor);
              if (!color) {
                unsupported = true;
                break;
              }
              if (color[3] > 0) layers.push(color);
            }
            if (unsupported || !layers.length || layers[layers.length - 1][3] !== 1 || !fg) {
              skipped++;
              continue;
            }
            let bg = layers.pop() as number[];
            while (layers.length) {
              const top = layers.pop() as number[];
              bg = [0, 1, 2].map((i) => top[i] * top[3] + bg[i] * (1 - top[3]));
              bg.push(1);
            }
            const a = light(fg),
              b = light(bg);
            const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
            const size = Number.parseFloat(style.fontSize);
            const large =
              size >= 24 || (size >= 18.6667 && Number.parseInt(style.fontWeight, 10) >= 700);
            checked++;
            if (ratio < (large ? 3 : 4.5))
              findings.push({
                text: text.slice(0, 80),
                tag: el.tagName,
                id: el.id,
                className: String(el.className).slice(0, 160),
                foreground: style.color,
                background: bg.slice(0, 3).map(Math.round),
                ratio,
                large,
              });
          }
          return { checked, skipped, findings };
        });
        results.push({ view, dark, seed, ...sample });
      }
    }
  }
  await writeFile(info.outputPath('rendered-text.json'), JSON.stringify(results, null, 2));
  expect(results).toHaveLength(30);
  for (const { view, dark, seed, checked, findings } of results) {
    const where = `${view} ${dark ? 'dark' : 'light'} ${seed ?? 'default'}`;
    expect(checked, `${where}: no text was measured`).toBeGreaterThan(0);
    expect.soft(findings, `${where}: low-contrast text`).toEqual([]);
  }
});
