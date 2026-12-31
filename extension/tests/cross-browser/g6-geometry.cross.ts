/**
 * Ported from avatar-geometry: the real Avatar and Icon components, measured pixel by pixel.
 * The pages are added to a throwaway copy of the build, since an extension page may only run
 * its own script files.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchTestExtension, type TestExtensionHandle } from 'extkitjs';
import { PNG } from 'pngjs';
import { compile } from 'svelte/compiler';
import { AVATAR_TIER_NAMES, type AvatarTier, avatarPx } from '../../src/utils/ui/avatar-size';
import { test_, until } from './g6-kit';
import { BROWSER } from './launch';

setDefaultTimeout(120_000);

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const LETTERS = ['N', 'S', 'G', 'W', 'A'];
const HALF_PX = 0.5;

interface Case {
  tier: AvatarTier;
  size: number;
  letter: string;
}
interface Cell extends Case {
  dy: number;
  dx: number;
}
const CASES: Case[] = AVATAR_TIER_NAMES.flatMap((tier) =>
  LETTERS.map((letter) => ({ tier, size: avatarPx(tier), letter }))
);

let work: string;
let ext: TestExtensionHandle;

async function bundle(entry: string, plugins: unknown[] = []) {
  const vite = await import('vite');
  const config = {
    root: ROOT,
    logLevel: 'silent',
    configFile: false,
    plugins,
    resolve: {
      alias: {
        '@': join(ROOT, 'src'),
        'svelte/internal/client': join(ROOT, 'node_modules/svelte/src/internal/client/index.js'),
      },
    },
    build: {
      write: false,
      minify: false,
      rollupOptions: { input: entry, output: { format: 'esm', entryFileNames: 'app.js' } },
    },
  };
  const result = await (
    vite.build as unknown as (c: typeof config) => Promise<{ output: { code?: string }[] }>
  )(config);
  const code = result.output.find((o) => o.code)?.code;
  if (!code) throw new Error('Vite produced no bundle');
  return code;
}

const page_ = (css: string, body: string, script: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}<script type="module" src="${script}"></script></body></html>`;

beforeAll(async () => {
  work = mkdtempSync(join(tmpdir(), 'g6-geometry-'));
  const source = join(ROOT, '.wxt', 'g6-geometry');
  mkdirSync(source, { recursive: true });
  const dist = join(work, 'ext');
  cpSync(join(ROOT, `.output/${BROWSER}-mv3`), dist, { recursive: true });

  const { js } = compile(
    readFileSync(join(ROOT, 'src/ui/components/primitives/Avatar.svelte'), 'utf8'),
    { generate: 'client', filename: 'Avatar.svelte', css: 'injected' }
  );
  writeFileSync(
    join(source, 'avatar.mjs'),
    js.code.replace(
      /from\s*["']@\/([^"']+)\.js["']/g,
      (_m, mod: string) => `from ${JSON.stringify(`../../src/${mod}.ts`)}`
    )
  );
  const cases = CASES.map((c, i) => ({ s: c.tier, l: c.letter, color: i % 2 ? 'geo-b' : 'geo-g' }));
  writeFileSync(
    join(source, 'avatar-entry.mjs'),
    `import { mount } from '../../node_modules/svelte/src/index-client.js';
import Avatar from './avatar.mjs';
${JSON.stringify(cases)}.forEach((c, i) => mount(Avatar, { target: document.getElementById('c' + i), props: { size: c.s, letter: c.l, color: c.color } }));
globalThis.__mounted = true;`
  );
  writeFileSync(
    join(source, 'icon-entry.mjs'),
    `import { mount } from 'svelte';
import Icon from '../../src/ui/components/icons/Icon.svelte';
for (const id of ['star-flex', 'star-noflex']) mount(Icon, { target: document.getElementById(id), props: { name: 'star', filled: false, class: 'w-5 h-5' } });
globalThis.__mounted = true;`
  );
  writeFileSync(join(dist, 'g6-avatar.js'), await bundle(join(source, 'avatar-entry.mjs')));
  const { svelte } = await import('@sveltejs/vite-plugin-svelte');
  writeFileSync(
    join(dist, 'g6-icon.js'),
    await bundle(join(source, 'icon-entry.mjs'), [svelte({ configFile: false })])
  );
  rmSync(source, { recursive: true, force: true });

  // A file of the copy: the extension's own policy refuses a data: font.
  cpSync(join(ROOT, 'tests/e2e/assets/roboto-latin-700-normal.woff2'), join(dist, 'g6.woff2'));
  const cells = CASES.map((_c, i) => `<div id="c${i}"></div>`).join('');
  for (const [name, stack] of [
    ['roboto', `'RobotoGeo',system-ui,sans-serif`],
    ['system', 'system-ui,sans-serif'],
  ]) {
    const css = `
  @font-face { font-family:'RobotoGeo'; font-style:normal; font-weight:700;
    src:url(g6.woff2) format('woff2'); }
  body { background:#000; margin:0; font-family:${stack}; }
  .flex{display:flex}.items-center{align-items:center}.justify-center{justify-content:center}
  .overflow-hidden{overflow:hidden}.rounded-full{border-radius:9999px}.relative{position:relative}
  .font-bold{font-weight:700}.uppercase{text-transform:uppercase}.leading-none{line-height:1}
  .select-none{user-select:none}.text-white{color:#fff}
  .geo-g{background:#2e7d32}.geo-b{background:#7b1fa2}
  #grid{display:flex;flex-wrap:wrap;gap:12px;padding:12px;align-content:flex-start}`;
    writeFileSync(
      join(dist, `g6-avatar-${name}.html`),
      page_(css, `<div id="grid">${cells}</div>`, 'g6-avatar.js')
    );
  }
  const button = (id: string, classes: string) =>
    `<div id="${id}-row"><button id="${id}" type="button" class="${classes}" style="border:0;background:transparent;color:#fff"></button></div>`;
  writeFileSync(
    join(dist, 'g6-icon.html'),
    page_(
      `body { background:#000; margin:0; font-family:system-ui,sans-serif; }
  .flex{display:flex}.items-center{align-items:center}.justify-center{justify-content:center}
  .flex-shrink-0{flex-shrink:0}.self-center{align-self:center}.p-1{padding:4px}.rounded{border-radius:4px}
  .w-5{width:20px}.h-5{height:20px}
  #star-flex-row,#star-noflex-row{display:flex;align-items:center;gap:8px;padding:16px;min-height:60px}`,
      button(
        'star-flex',
        'flex flex-shrink-0 self-center items-center justify-center p-1 rounded'
      ) + button('star-noflex', 'flex-shrink-0 self-center p-1 rounded'),
      'g6-icon.js'
    )
  );
  ext = await launchTestExtension({
    browser: BROWSER,
    rootDir: ROOT,
    outDir: dist,
    headless: true,
    windowSize: { width: 1800, height: 1400 },
  });
});

afterAll(async () => {
  await ext?.close();
  if (work) rmSync(work, { recursive: true, force: true });
});

async function shot(name: string, width: number, height: number) {
  const page = await ext.openPage(name);
  await page.setViewportSize(width, height);
  await until(() => page.evaluate('globalThis.__mounted === true'), 'the components');
  await page.evaluate(
    `document.fonts.ready.then(() => Promise.all(${JSON.stringify(AVATAR_TIER_NAMES.map(avatarPx))}.map((s) => document.fonts.load('700 ' + s + 'px RobotoGeo')))).then(() => true)`
  );
  await Bun.sleep(200);
  return page;
}

function measure(png: Buffer, cases: Case[]): Cell[] {
  const { width: W, height: H, data: d } = PNG.sync.read(png);
  const px = (x: number, y: number): [number, number, number] => {
    const i = (y * W + x) * 4;
    return [d[i], d[i + 1], d[i + 2]];
  };
  const isColored = (x: number, y: number): boolean => {
    const [r, g, b] = px(x, y);
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    return mx - mn > 60 && mx > 60 && mx < 245;
  };
  const isLetter = (x: number, y: number): boolean => {
    const [r, g, b] = px(x, y);
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    return mx > 150 && mx - mn < 45;
  };

  // Connected components of the colored avatar discs.
  const seen = new Uint8Array(W * H);
  const discs: Array<{ minX: number; maxX: number; minY: number; maxY: number }> = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (seen[idx] || !isColored(x, y)) continue;
      const stack: Array<[number, number]> = [[x, y]];
      seen[idx] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let n = 0;
      while (stack.length) {
        const [cx, cy] = stack.pop() as [number, number];
        n++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const ni = ny * W + nx;
            if (!seen[ni] && isColored(nx, ny)) {
              seen[ni] = 1;
              stack.push([nx, ny]);
            }
          }
        }
      }
      if (n > 40) discs.push({ minX, maxX, minY, maxY });
    }
  }
  discs.sort((a, b) => a.minY - b.minY || a.minX - b.minX);
  if (discs.length < cases.length) {
    throw new Error(`Expected ${cases.length} avatar discs, measured ${discs.length}`);
  }

  const out: Cell[] = [];
  for (let i = 0; i < cases.length; i++) {
    const disc = discs[i];
    let lx0 = Number.POSITIVE_INFINITY;
    let lx1 = Number.NEGATIVE_INFINITY;
    let ly0 = Number.POSITIVE_INFINITY;
    let ly1 = Number.NEGATIVE_INFINITY;
    let ink = 0;
    for (let yy = disc.minY; yy <= disc.maxY; yy++) {
      for (let xx = disc.minX; xx <= disc.maxX; xx++) {
        if (isLetter(xx, yy)) {
          if (xx < lx0) lx0 = xx;
          if (xx > lx1) lx1 = xx;
          if (yy < ly0) ly0 = yy;
          if (yy > ly1) ly1 = yy;
          ink++;
        }
      }
    }
    if (ink === 0) {
      throw new Error(
        `No letter ink for ${cases[i].size}px '${cases[i].letter}' ` +
          `(disc x${disc.minX}-${disc.maxX} y${disc.minY}-${disc.maxY})`
      );
    }
    const ccx = (disc.minX + disc.maxX) / 2;
    const ccy = (disc.minY + disc.maxY) / 2;
    out.push({
      tier: cases[i].tier,
      size: cases[i].size,
      letter: cases[i].letter,
      dy: (ly0 + ly1) / 2 - ccy,
      dx: (lx0 + lx1) / 2 - ccx,
    });
  }
  return out;
}

// Firefox has no text-box-trim, so it uses the fallback that the unit tests cover.
test.skipIf(BROWSER !== 'chrome')(
  test_('avatar letters are pixel-centred within half a pixel on both axes'),
  async () => {
    const violations: string[] = [];
    for (const font of ['roboto', 'system']) {
      const page = await shot(`g6-avatar-${font}.html`, 1800, 1400);
      expect(
        await page.evaluate(
          `(() => { const s = getComputedStyle(document.querySelector('#grid span')); return [s.getPropertyValue('text-box-trim').trim(), s.transform]; })()`
        )
      ).toEqual(['trim-both', 'none']);
      for (const cell of measure(Buffer.from(await page.screenshot()), CASES)) {
        // Linux places glyphs on whole pixels, so some letters land 1px sideways.
        const dxLimit = process.platform === 'linux' ? 1 : HALF_PX;
        if (Math.abs(cell.dy) > HALF_PX || Math.abs(cell.dx) > dxLimit) {
          violations.push(`${font} ${cell.size}px ${cell.letter} dy=${cell.dy} dx=${cell.dx}`);
        }
      }
      await page.close();
    }
    expect(violations).toEqual([]);
  }
);

test(test_('the Icon sits centred in a flex button and off centre without one'), async () => {
  const page = await shot('g6-icon.html', 900, 400);
  const boxes = await page.evaluate<Record<string, { x: number; y: number; w: number; h: number }>>(
    `Object.fromEntries(['star-flex', 'star-noflex'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, { x: r.x, y: r.y, w: r.width, h: r.height }]; }))`
  );
  const { width, data } = PNG.sync.read(Buffer.from(await page.screenshot()));
  const offset = (b: { x: number; y: number; w: number; h: number }) => {
    const x0 = Math.round(b.x),
      y0 = Math.round(b.y),
      x1 = Math.round(b.x + b.w),
      y1 = Math.round(b.y + b.h);
    const xs: number[] = [],
      ys: number[] = [];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = (y * width + x) * 4;
        if ((data[i] ?? 0) > 150 && (data[i + 1] ?? 0) > 150 && (data[i + 2] ?? 0) > 150) {
          xs.push(x);
          ys.push(y);
        }
      }
    expect(xs.length).toBeGreaterThan(0);
    return {
      dx: (Math.min(...xs) + Math.max(...xs)) / 2 - (x0 + x1) / 2,
      dy: (Math.min(...ys) + Math.max(...ys)) / 2 - (y0 + y1) / 2,
    };
  };
  const flex = offset(boxes['star-flex'] as never);
  expect(Math.abs(flex.dy)).toBeLessThanOrEqual(HALF_PX);
  expect(Math.abs(flex.dx)).toBeLessThanOrEqual(HALF_PX);
  expect(Math.abs(offset(boxes['star-noflex'] as never).dy)).toBeGreaterThan(1);
  await page.close();
});
