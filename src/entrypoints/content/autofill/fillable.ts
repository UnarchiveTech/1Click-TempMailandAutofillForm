/**
 * Guard for which page fields the extension is willing to write into.
 *
 * Every autofill path must agree on this: OTP detection (`isVisibleInput`),
 * username/email detection, and the password/confirm fills all check
 * visibility + editability so a page cannot plant hidden / disabled /
 * read-only / off-screen inputs to harvest generated passwords or
 * refilled saved logins. Without it, a crafted page can point autofill at a
 * field it controls and read the value on the synthetic input events.
 */

/** Further than this left of / above the document is a parked (honeypot) field. */
const OFFSCREEN_PX = -500;

function hiddenByAncestor(el: Element): boolean {
  let node: Element | null = el;
  while (node) {
    const root = node.getRootNode() as ShadowRoot;
    node = node.parentElement ?? root.host ?? null;
    if (!node) break;
    const st = getComputedStyle(node);
    if (st.display === 'none' || st.opacity === '0') return true;
  }
  return false;
}

export function isFillableField(
  el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
): boolean {
  if (el instanceof HTMLInputElement && el.type === 'hidden') return false;
  if (el.disabled || ('readOnly' in el && el.readOnly)) return false;
  try {
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    const view = el.ownerDocument.defaultView;
    if (
      rect.right + (view?.scrollX || 0) <= OFFSCREEN_PX ||
      rect.bottom + (view?.scrollY || 0) <= OFFSCREEN_PX
    )
      return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    if (hiddenByAncestor(el)) return false;
  } catch {
    // getBoundingClientRect / getComputedStyle can throw on detached nodes
    return false;
  }
  return true;
}
