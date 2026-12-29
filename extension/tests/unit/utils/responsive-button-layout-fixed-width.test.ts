import { expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { responsiveButtonLayout } from '@/utils/ui/responsive-button-layout.js';

/** Fit two buttons whose labels are 60px and 120px wide into a row. */
function fit(rowWidth: number, coded: (number | undefined)[]) {
  const dom = new JSDOM('<div id="row"><button>Copy</button><button>Download</button></div>');
  const row = dom.window.document.querySelector<HTMLElement>('#row');
  if (!row) throw new Error('Missing test row');
  const buttons = [...row.querySelectorAll<HTMLElement>('button')];
  const original = {
    document: globalThis.document,
    getComputedStyle: globalThis.getComputedStyle,
    ResizeObserver: globalThis.ResizeObserver,
    MutationObserver: globalThis.MutationObserver,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  try {
    globalThis.document = dom.window.document;
    globalThis.getComputedStyle = dom.window.getComputedStyle.bind(
      dom.window
    ) as typeof getComputedStyle;
    globalThis.ResizeObserver = class {
      observe() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    globalThis.MutationObserver = class {
      observe() {}
      disconnect() {}
    } as unknown as typeof MutationObserver;
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};
    Object.defineProperty(row, 'clientWidth', { value: rowWidth, configurable: true });
    row.style.columnGap = '12px';
    for (const [index, button] of buttons.entries()) {
      const width = coded[index];
      if (width) button.dataset.fixedWidth = String(width);
      button.getClientRects = () => [1] as unknown as DOMRectList;
      button.getBoundingClientRect = () => ({ width: [60, 120][index] }) as DOMRect;
    }
    const action = responsiveButtonLayout(row);
    const result = {
      state: row.dataset.responsiveButtonLayoutState,
      widths: buttons.map((button) => button.style.width),
      gap: row.style.gap,
    };
    action.destroy();
    return result;
  } finally {
    Object.assign(globalThis, original);
    dom.window.close();
  }
}

test('coded widths are kept and spare space is left unused', () => {
  expect(fit(400, [96, 140])).toMatchObject({ state: 'fixed', widths: ['96px', '140px'] });
});

test('a button without a coded width keeps its natural width', () => {
  expect(fit(400, [96])).toMatchObject({ state: 'fixed', widths: ['96px', '120px'] });
});

test('a label longer than its coded width grows the button', () => {
  expect(fit(400, [96, 80])).toMatchObject({ state: 'fixed', widths: ['96px', '120px'] });
});

test('the ordinary rules take over when coded widths exceed the row', () => {
  expect(fit(400, [300, 300]).state).not.toBe('fixed');
});

test('a row without coded widths still fills the row', () => {
  expect(fit(400, []).state).toBe('stretch');
});
