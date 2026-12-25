import { expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { responsiveButtonLayout } from '@/utils/ui/responsive-button-layout.js';

test('overflow fitting reads each button direction once per evaluation', () => {
  const dom = new JSDOM(
    '<div id="row"><button><span>First</span></button><button><span>Second</span></button></div>'
  );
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
  let directionReads = 0;
  try {
    globalThis.document = dom.window.document;
    globalThis.getComputedStyle = ((element: Element) => {
      if (buttons.includes(element as HTMLElement)) directionReads++;
      return dom.window.getComputedStyle(element);
    }) as typeof getComputedStyle;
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
    Object.defineProperty(row, 'clientWidth', { value: 80, configurable: true });
    for (const button of buttons) {
      button.getClientRects = () => [1] as unknown as DOMRectList;
      button.getBoundingClientRect = () => ({ width: 200 }) as DOMRect;
    }
    const action = responsiveButtonLayout(row);
    expect(row.dataset.responsiveButtonLayoutState).toBe('trunc');
    expect(directionReads).toBe(buttons.length);
    action.destroy();

    // A row that fits after compression must use the widths from that fitting
    // step instead of forcing the same layout and measuring it a second time.
    Object.defineProperty(row, 'clientWidth', { value: 140, configurable: true });
    row.style.columnGap = '0px';
    const measurements = new Map<string, number>();
    for (const button of buttons) {
      button.getBoundingClientRect = () => {
        const padding = Number.parseFloat(button.style.paddingLeft) || 0;
        const key = `${button.textContent}:${padding}`;
        measurements.set(key, (measurements.get(key) ?? 0) + 1);
        return { width: 50 + padding * 2 } as DOMRect;
      };
    }
    const fittedAction = responsiveButtonLayout(row);
    expect(row.dataset.responsiveButtonLayoutState).not.toBe('trunc');
    for (const button of buttons) {
      const key = `${button.textContent}:${Number.parseFloat(button.style.paddingLeft)}`;
      expect(measurements.get(key)).toBe(1);
    }
    fittedAction.destroy();
  } finally {
    Object.assign(globalThis, original);
    dom.window.close();
  }
});
