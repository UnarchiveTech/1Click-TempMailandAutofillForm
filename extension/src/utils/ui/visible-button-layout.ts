import { responsiveButtonLayout } from './responsive-button-layout.js';

/** Defer expensive row fitting; keep its DOM controls and CSS tier available. */
export function visibleButtonLayout(node: HTMLElement, deferred = false): { destroy(): void } {
  let disposed = false;
  let layout: ReturnType<typeof responsiveButtonLayout> | undefined;
  let observer: IntersectionObserver | undefined;
  const start = () => {
    if (disposed || layout) return;
    observer?.disconnect();
    observer = undefined;
    node.removeEventListener('focusin', start);
    node.removeEventListener('pointerdown', start);
    layout = responsiveButtonLayout(node);
  };

  if (!deferred || typeof IntersectionObserver === 'undefined') {
    start();
  } else {
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) start();
      },
      { rootMargin: '160px 0px' }
    );
    observer.observe(node);
    // Focus can scroll an offscreen keyboard target into view before IO fires.
    node.addEventListener('focusin', start);
    node.addEventListener('pointerdown', start);
  }

  return {
    destroy() {
      disposed = true;
      observer?.disconnect();
      node.removeEventListener('focusin', start);
      node.removeEventListener('pointerdown', start);
      layout?.destroy();
    },
  };
}
