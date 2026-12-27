/**
 * Allocation-free element traversal for the shadow-root deep scans.
 *
 * `querySelectorAll('*')` builds a NodeList entry for every element, which cost
 * ~7-8 ms per whole-document walk on a 15 k-node page - and the idle auth probe
 * runs such a walk every few seconds in every top frame. The deep scans in
 * `entrypoints/content/content-frame-gate.ts` and
 * `features/intelligence/dom-pierce.ts` both need the same enumeration, so they
 * share this pointer walk instead of each growing their own copy.
 *
 * `root` itself is never visited; open shadow roots are NOT entered (callers
 * decide how to follow them).
 */
export function forEachElement(
  root: Document | ShadowRoot | Element,
  visit: (element: Element) => void
): void {
  // Element nodeType (1) rather than `instanceof Element`: the latter needs a
  // loader global and misses elements from another realm (iframes, jsdom).
  const boundary = (root as Node).nodeType === 1 ? (root as Element) : null;
  let element: Element | null = (root as ParentNode).firstElementChild;
  while (element) {
    visit(element);
    if (element.firstElementChild) {
      element = element.firstElementChild;
      continue;
    }
    while (element && !element.nextElementSibling) {
      const parent: Element | null = element.parentElement;
      if (!parent || parent === boundary) {
        element = null;
        break;
      }
      element = parent;
    }
    if (element) element = element.nextElementSibling;
  }
}
