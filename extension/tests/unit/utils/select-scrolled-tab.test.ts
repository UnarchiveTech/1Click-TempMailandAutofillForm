import { expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { selectScrolledTab } from '@/utils/ui/select-scrolled-tab.js';

test.each([false, true])(
  'horizontal scroll selects the reached tab unless past the tabs (%s)',
  async (overFilter) => {
    const dom = new JSDOM(
      '<div><button role="tab" aria-selected="true">First</button><button role="tab" aria-selected="false">Last</button><button data-tab-scroll-filter>Label</button></div>'
    );
    const list = dom.window.document.querySelector('div') as unknown as HTMLElement;
    const [first, last, label] = Array.from(list.querySelectorAll('button'));
    const rect = (left: number, right: number) => ({
      left,
      right,
      top: 0,
      bottom: 20,
      width: right - left,
      height: 20,
      x: left,
      y: 0,
      toJSON() {},
    });
    list.getBoundingClientRect = () => rect(0, 100);
    Object.defineProperties(list, { scrollWidth: { value: 180 }, clientWidth: { value: 100 } });
    first.getBoundingClientRect = () => rect(-80, -10);
    last.getBoundingClientRect = () => (overFilter ? rect(8, 40) : rect(30, 90));
    label.getBoundingClientRect = () => (overFilter ? rect(42, 100) : rect(92, 150));
    const prior = globalThis.getComputedStyle;
    globalThis.getComputedStyle = dom.window.getComputedStyle.bind(
      dom.window
    ) as typeof getComputedStyle;
    let selected = 0;
    let filtered = 0;
    label.addEventListener('click', () => {
      filtered++;
    });
    last.addEventListener('click', () => {
      selected++;
    });
    const action = selectScrolledTab(list);
    try {
      list.dispatchEvent(new dom.window.Event('scroll'));
      await Bun.sleep(200);
      expect(selected).toBe(0);
      list.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaY: 50 }));
      expect(list.hasAttribute('data-tab-scroll-fallback')).toBe(true);
      list.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaX: 50 }));
      expect(list.hasAttribute('data-tab-scroll-fallback')).toBe(false);
      list.dispatchEvent(new dom.window.Event('scroll'));
      await Bun.sleep(200);
      expect(selected).toBe(overFilter ? 0 : 1);
      expect(filtered).toBe(0);
    } finally {
      action.destroy();
      globalThis.getComputedStyle = prior;
      dom.window.close();
    }
  }
);
