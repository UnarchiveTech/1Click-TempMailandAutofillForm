/** Select the tab reached by a user-driven horizontal scroll, without reacting to programmatic scrolling. */
export function selectScrolledTab(list: HTMLElement, allowVerticalWheel = false) {
  list.setAttribute('data-tab-scroll', '');
  let gesture = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const begin = (event: WheelEvent | TouchEvent) => {
    if (event.type === 'wheel') {
      const wheel = event as WheelEvent;
      if (wheel.ctrlKey || wheel.metaKey) return;
      const horizontal = Math.abs(wheel.deltaX) > Math.abs(wheel.deltaY);
      if (horizontal) list.removeAttribute('data-tab-scroll-fallback');
      else if (!allowVerticalWheel) {
        if (list.scrollWidth > list.clientWidth + 1)
          list.setAttribute('data-tab-scroll-fallback', '');
        return;
      }
    }
    gesture = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      gesture = false;
    }, 200);
  };
  const onScroll = () => {
    if (!gesture) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      gesture = false;
      const rect = list.getBoundingClientRect();
      const center = (rect.left + rect.right) / 2;
      const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      if (!buttons.length) return;
      // Mixed strips can continue into label filters after the final tab.
      // Scrolling into that region should leave the mailbox status alone.
      if (list.querySelector('[data-tab-scroll-filter]')) {
        const first = buttons[0].getBoundingClientRect();
        const last = buttons[buttons.length - 1].getBoundingClientRect();
        if (center < Math.min(first.left, last.left) || center > Math.max(first.right, last.right))
          return;
      }
      let nearest = buttons.reduce<HTMLButtonElement | null>((best, button) => {
        const bounds = button.getBoundingClientRect();
        if (bounds.right <= rect.left || bounds.left >= rect.right) return best;
        if (!best) return button;
        const prior = best.getBoundingClientRect();
        return Math.abs((bounds.left + bounds.right) / 2 - center) <
          Math.abs((prior.left + prior.right) / 2 - center)
          ? button
          : best;
      }, null);
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (first && last) {
        const firstRect = first.getBoundingClientRect();
        const lastRect = last.getBoundingClientRect();
        const rtl = getComputedStyle(list).direction === 'rtl';
        const firstClipped = rtl
          ? firstRect.right > rect.right + 1
          : firstRect.left < rect.left - 1;
        const lastVisible = rtl ? lastRect.left >= rect.left - 1 : lastRect.right <= rect.right + 1;
        if (nearest && firstClipped && lastVisible) nearest = last;
      }
      if (nearest && nearest.getAttribute('aria-selected') !== 'true' && !nearest.disabled)
        nearest.click();
    }, 160);
  };
  list.addEventListener('wheel', begin, { passive: true });
  list.addEventListener('touchstart', begin, { passive: true });
  list.addEventListener('scroll', onScroll, { passive: true });
  return {
    destroy() {
      list.removeAttribute('data-tab-scroll');
      list.removeAttribute('data-tab-scroll-fallback');
      clearTimeout(timer);
      list.removeEventListener('wheel', begin);
      list.removeEventListener('touchstart', begin);
      list.removeEventListener('scroll', onScroll);
    },
  };
}
