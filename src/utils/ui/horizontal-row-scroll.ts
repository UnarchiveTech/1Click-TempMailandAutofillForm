import { readable } from 'svelte/store';
import { browser } from 'wxt/browser';

export type HorizontalRowAction = 'archive' | 'delete' | 'none';
export type HorizontalRowActions = Record<'left' | 'right', HorizontalRowAction>;
export const DEFAULT_HORIZONTAL_ROW_ACTIONS: HorizontalRowActions = {
  left: 'delete',
  right: 'archive',
};

export function normalizeHorizontalRowAction(value: unknown, fallback: HorizontalRowAction) {
  return value === 'archive' || value === 'delete' || value === 'none' ? value : fallback;
}

export const HORIZONTAL_ROW_ACTION_KEYS = {
  left: 'horizontalRowActionLeft',
  right: 'horizontalRowActionRight',
} as const;

export const horizontalRowActions = readable(DEFAULT_HORIZONTAL_ROW_ACTIONS, (_set, update) => {
  let active = true;
  const changed = new Set<keyof HorizontalRowActions>();
  const { left, right } = HORIZONTAL_ROW_ACTION_KEYS;
  const onChange: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area !== 'local') return;
    for (const direction of ['left', 'right'] as const) {
      const key = HORIZONTAL_ROW_ACTION_KEYS[direction];
      if (!(key in changes)) continue;
      changed.add(direction);
      const action = normalizeHorizontalRowAction(
        changes[key]?.newValue,
        DEFAULT_HORIZONTAL_ROW_ACTIONS[direction]
      );
      update((current) => ({ ...current, [direction]: action }));
    }
  };
  browser.storage.onChanged.addListener(onChange);
  void browser.storage.local
    .get([left, right])
    .then((result) => {
      if (!active) return;
      update((current) => ({
        left: changed.has('left')
          ? current.left
          : normalizeHorizontalRowAction(result[left], DEFAULT_HORIZONTAL_ROW_ACTIONS.left),
        right: changed.has('right')
          ? current.right
          : normalizeHorizontalRowAction(result[right], DEFAULT_HORIZONTAL_ROW_ACTIONS.right),
      }));
    })
    .catch(() => {});
  return () => {
    active = false;
    browser.storage.onChanged.removeListener(onChange);
  };
});

type RowHandlers = Partial<Record<Exclude<HorizontalRowAction, 'none'>, () => void>> & {
  animate?: boolean;
};
const GESTURE_IDLE_MS = 240;
const ACTION_THRESHOLD_PX = 80;

export class HorizontalWheelGesture<T> {
  private target: T | undefined;
  private lastTime = -Infinity;
  private distance = 0;

  offset(target: T): number {
    return target === this.target && !this.locked ? this.distance : 0;
  }
  private locked = false;

  push(target: T, delta: number, time: number): boolean {
    if (time - this.lastTime >= GESTURE_IDLE_MS) {
      this.target = target;
      this.distance = 0;
      this.locked = false;
    }
    this.lastTime = time;
    if (this.locked) return false;
    if (target !== this.target) {
      this.locked = true;
      return false;
    }
    if (Math.sign(this.distance) !== Math.sign(delta)) this.distance = 0;
    this.distance += delta;
    if (Math.abs(this.distance) < ACTION_THRESHOLD_PX) return false;
    this.locked = true;
    return true;
  }
}

const gestures = new WeakMap<Document, HorizontalWheelGesture<HTMLElement>>();

function hasOwnHorizontalScroll(event: WheelEvent, row: HTMLElement): boolean {
  for (const target of event.composedPath()) {
    if (target === row) break;
    if (!(target instanceof HTMLElement)) continue;
    if (
      target.matches(
        '[data-wheel-scroll], input, textarea, select, [contenteditable], [role="slider"]'
      )
    )
      return true;
    if (
      target.scrollWidth > target.clientWidth &&
      /^(?:auto|scroll)$/.test(getComputedStyle(target).overflowX)
    )
      return true;
  }
  return false;
}

export function horizontalRowScroll(node: HTMLElement, handlers: RowHandlers | null) {
  const doc = node.ownerDocument;
  let gesture = gestures.get(doc);
  if (!gesture) {
    gesture = new HorizontalWheelGesture();
    gestures.set(doc, gesture);
  }
  const wheelGesture = gesture;
  let actions = DEFAULT_HORIZONTAL_ROW_ACTIONS;
  const unsubscribe = horizontalRowActions.subscribe((value) => (actions = value));
  let settle: ReturnType<typeof setTimeout> | undefined;
  let animation: Animation | undefined;
  const onWheel = (event: WheelEvent) => {
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      Math.abs(event.deltaX) <= Math.abs(event.deltaY) ||
      hasOwnHorizontalScroll(event, node)
    )
      return;
    const action = actions[event.deltaX < 0 ? 'left' : 'right'];
    const handler = action === 'none' ? undefined : handlers?.[action];
    if (handler) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (animation) return;
    const pixelScale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientWidth : 1;
    const triggered = wheelGesture.push(node, event.deltaX * pixelScale, event.timeStamp);
    if (!handler) return;
    if (!handlers?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (triggered) handler();
      return;
    }
    clearTimeout(settle);
    const offset = wheelGesture.offset(node);
    if (offset) {
      node.style.translate = `${Math.max(-80, Math.min(80, offset))}px`;
      settle = setTimeout(() => {
        animation = node.animate([{ translate: node.style.translate }, { translate: '0px' }], {
          duration: 150,
          easing: 'ease-out',
        });
        node.style.translate = '';
        void animation.finished
          .catch(() => {})
          .finally(() => {
            animation = undefined;
          });
      }, GESTURE_IDLE_MS);
    }
    if (triggered) {
      animation = node.animate(
        [
          { translate: node.style.translate || '0px' },
          { translate: `${Math.sign(event.deltaX) * 110}px` },
        ],
        { duration: 140, easing: 'ease-out' }
      );
      node.style.translate = '';
      void animation.finished
        .then(handler, () => {})
        .finally(() => {
          animation = undefined;
        });
    }
  };
  node.addEventListener('wheel', onWheel, { passive: false });
  return {
    update(value: RowHandlers | null) {
      handlers = value;
    },
    destroy() {
      clearTimeout(settle);
      animation?.cancel();
      node.style.translate = '';
      node.removeEventListener('wheel', onWheel);
      unsubscribe();
    },
  };
}
