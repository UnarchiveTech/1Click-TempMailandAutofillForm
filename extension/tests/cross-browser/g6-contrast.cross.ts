/** Ported from md3-rendered-text-contrast (the JSON evidence file is left out). */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import { generateThemeColors } from '../../src/utils/theme/theme-generator';
import { open, T, test_ } from './g6-kit';
import { launch } from './launch';

setDefaultTimeout(240_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

/** Runs in the page: the contrast of every visible run of text on a solid background. */
const MEASURE = `(() => {
  const rgba = (color) => {
    const m = /^rgba?\\(\\s*([\\d.]+)[, ]+\\s*([\\d.]+)[, ]+\\s*([\\d.]+)(?:\\s*[,/]\\s*([\\d.]+))?\\s*\\)$/.exec(color);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ? Number(m[4]) : 1] : null;
  };
  const light = (c) => {
    const v = c.slice(0, 3).map((x) => { const s = x / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const findings = [];
  let checked = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent?.trim();
    const el = walker.currentNode.parentElement;
    if (!text || !el || el.closest('script,style,[aria-hidden="true"],button:disabled,[aria-disabled="true"]')) continue;
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    if (!rect.width || !rect.height || rect.right <= 0 || rect.bottom <= 0 || rect.left >= innerWidth || rect.top >= innerHeight || style.visibility !== 'visible' || style.display === 'none') continue;
    const fg = rgba(style.color);
    const layers = [];
    let unsupported = fg?.[3] !== 1;
    for (let current = el; current && !unsupported; current = current.parentElement) {
      const s = getComputedStyle(current);
      if (Number(s.opacity) !== 1 || s.backgroundImage !== 'none' || s.filter !== 'none' || (s.backdropFilter ?? 'none') !== 'none' || s.mixBlendMode !== 'normal') { unsupported = true; break; }
      const color = rgba(s.backgroundColor);
      if (!color) { unsupported = true; break; }
      if (color[3] > 0) layers.push(color);
    }
    if (unsupported || !layers.length || layers[layers.length - 1][3] !== 1 || !fg) continue;
    let bg = layers.pop();
    while (layers.length) {
      const top = layers.pop();
      bg = [0, 1, 2].map((i) => top[i] * top[3] + bg[i] * (1 - top[3]));
      bg.push(1);
    }
    const a = light(fg), b = light(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = Number.parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.6667 && Number.parseInt(style.fontWeight, 10) >= 700);
    checked++;
    if (ratio < (large ? 3 : 4.5)) findings.push({ text: text.slice(0, 80), tag: el.tagName, color: style.color, ratio });
  }
  return { checked, findings };
})()`;

test(test_('rendered text contrast across views and seed palettes'), async () => {
  const failures: string[] = [];
  let samples = 0;
  for (const view of ['mailbox', 'addresses', 'organize', 'settings', 'autofill']) {
    const page = await open(ext, `popup.html?view=${view}`);
    await page.expect({ css: '.view-crossfade', nth: 'first' }, T).toHaveCount(1);
    await page.evaluate(`(() => {
      const style = document.createElement('style');
      style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
      document.head.append(style);
    })()`);
    await Bun.sleep(500);
    for (const dark of [false, true]) {
      for (const seed of [null, '#ff0000', '#0000ff']) {
        const colors = seed ? await generateThemeColors(seed, dark, 0) : {};
        await page.evaluate(`(() => {
          const root = document.documentElement;
          for (const key of Array.from(root.style)) if (key.startsWith('--md-')) root.style.removeProperty(key);
          root.dataset.theme = '${dark ? 'dark' : 'light'}-standard';
          for (const [key, value] of Object.entries(${JSON.stringify(colors)})) root.style.setProperty(key, value);
          return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
        })()`);
        const { checked, findings } = await page.evaluate<{ checked: number; findings: object[] }>(
          MEASURE
        );
        const where = `${view} ${dark ? 'dark' : 'light'} ${seed ?? 'default'}`;
        samples++;
        if (!checked) failures.push(`${where}: no text was measured`);
        for (const finding of findings) failures.push(`${where}: ${JSON.stringify(finding)}`);
      }
    }
    await page.close();
  }
  expect(samples).toBe(30);
  expect(failures).toEqual([]);
});
