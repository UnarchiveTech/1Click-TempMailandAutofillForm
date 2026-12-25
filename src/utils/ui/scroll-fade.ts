/**
 * Fades the edge of a horizontal strip while more of it is scrolled out of view,
 * so a cut-off tab reads as "scroll for more" rather than as clipped text.
 */
const FADE = '1.5rem';

export function scrollFade(node: HTMLElement): { destroy: () => void } {
  const update = () => {
    const overflow = node.scrollWidth - node.clientWidth;
    let mask = '';
    if (overflow > 1) {
      const rtl = getComputedStyle(node).direction === 'rtl';
      // scrollLeft runs from 0 to -overflow in right-to-left layouts.
      const travelled = Math.abs(node.scrollLeft);
      const before = travelled > 1;
      const after = travelled < overflow - 1;
      const left = (rtl ? after : before) ? `transparent, black ${FADE}` : 'black, black';
      const right = (rtl ? before : after)
        ? `black calc(100% - ${FADE}), transparent`
        : 'black, black';
      mask = `linear-gradient(to right, ${left}, ${right})`;
    }
    node.style.maskImage = mask;
  };

  node.addEventListener('scroll', update, { passive: true });
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
  observer?.observe(node);
  const mutations = typeof MutationObserver === 'undefined' ? null : new MutationObserver(update);
  mutations?.observe(node, { childList: true, subtree: true, characterData: true });
  update();

  return {
    destroy() {
      node.removeEventListener('scroll', update);
      observer?.disconnect();
      mutations?.disconnect();
    },
  };
}
