import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';

let starts = 0;
let stops = 0;
mock.module('@/utils/ui/responsive-button-layout.js', () => ({
  responsiveButtonLayout: () => {
    starts++;
    return {
      destroy: () => {
        stops++;
      },
    };
  },
}));
afterAll(() => {
  mock.restore();
});

const { visibleButtonLayout } = await import('@/utils/ui/visible-button-layout.js');
const globals = globalThis as { IntersectionObserver?: typeof IntersectionObserver };
const original = globals.IntersectionObserver;
const observers: FakeIntersectionObserver[] = [];
class FakeIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = '160px 0px';
  readonly scrollMargin = '0px';
  readonly thresholds = [0];
  disconnected = false;
  observed: Element | null = null;
  constructor(private callback: IntersectionObserverCallback) {
    observers.push(this);
  }
  observe(node: Element) {
    this.observed = node;
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  trigger(visible: boolean) {
    this.callback([{ isIntersecting: visible } as IntersectionObserverEntry], this);
  }
}
beforeEach(() => {
  starts = 0;
  stops = 0;
  observers.length = 0;
  globals.IntersectionObserver = FakeIntersectionObserver;
});
afterEach(() => {
  globals.IntersectionObserver = original;
});

const node = () => new EventTarget() as unknown as HTMLElement;

test('offscreen controls fit on first keyboard focus without waiting for intersection', () => {
  const element = node();
  const action = visibleButtonLayout(element, true);
  observers[0].trigger(false);
  expect(starts).toBe(0);
  element.dispatchEvent(new Event('focusin'));
  expect(starts).toBe(1);
  observers[0].trigger(true);
  element.dispatchEvent(new Event('pointerdown'));
  expect(starts).toBe(1);
  action.destroy();
  expect(stops).toBe(1);
});

test('intersection initializes existing fitting once and leaves it active until teardown', () => {
  const action = visibleButtonLayout(node(), true);
  observers[0].trigger(true);
  expect(starts).toBe(1);
  expect(observers[0].disconnected).toBe(true);
  observers[0].trigger(false);
  observers[0].trigger(true);
  expect(starts).toBe(1);
  expect(stops).toBe(0);
  action.destroy();
  expect(stops).toBe(1);
});

test('late intersection after an unmounted row cannot start fitting', () => {
  const action = visibleButtonLayout(node(), true);
  action.destroy();
  observers[0].trigger(true);
  expect(starts).toBe(0);
  expect(stops).toBe(0);
});

test('ordinary groups and browsers without IntersectionObserver fit immediately', () => {
  const normal = visibleButtonLayout(node());
  expect(starts).toBe(1);
  expect(observers).toHaveLength(0);
  globals.IntersectionObserver = undefined;
  const fallback = visibleButtonLayout(node(), true);
  expect(starts).toBe(2);
  normal.destroy();
  fallback.destroy();
  expect(stops).toBe(2);
});
