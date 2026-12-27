/**
 * DOM piercing: open shadow roots + same-origin iframes.
 *
 * Every collector here used to discover shadow hosts with
 * `Array.from(root.querySelectorAll('*'))` - one full element materialisation
 * per root, per call - and `collectFormsDeep` did it twice (once for `form`,
 * once for `iframe`). On a 15 k-node page that made the scan paths the largest
 * content-script cost in the host-page trace (66-79 ms per session). Discovery
 * is now a single allocation-free pointer walk shared by all collectors, and
 * each call queries through the roots it found instead of re-walking the tree
 * per selector.
 */

import { forEachElement } from '@/utils/dom/element-walk.js';

const MAX_DEPTH = 10;

/** `root` plus every open shadow root reachable from it, in discovery order. */
function collectPiercedRoots(
  initialRoot: Document | ShadowRoot | Element,
  maxDepth: number = MAX_DEPTH
): Array<Document | ShadowRoot | Element> {
  const out: Array<Document | ShadowRoot | Element> = [];
  const pending: Array<{ root: Document | ShadowRoot | Element; depth: number }> = [
    { root: initialRoot, depth: 0 },
  ];
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current || current.depth > maxDepth) continue;
    out.push(current.root);
    const nextDepth = current.depth + 1;
    if (nextDepth > maxDepth) continue;
    const found: Element[] = [];
    try {
      forEachElement(current.root, (element) => {
        if (element.shadowRoot) found.push(element);
      });
    } catch {
      /* intentional: closed shadow roots stay opaque; hostile DOM is skipped */
    }
    // Reverse push so the stack pops hosts in document order, keeping the
    // depth-first discovery order of the previous recursive implementation.
    for (let index = found.length - 1; index >= 0; index -= 1) {
      const shadow = found[index]?.shadowRoot;
      if (shadow) pending.push({ root: shadow, depth: nextDepth });
    }
  }
  return out;
}

/** Append this root's matches without spreading a large NodeList into `push`. */
function pushMatches<T extends Element>(root: ParentNode, selector: string, out: T[]): void {
  try {
    const matches = root.querySelectorAll(selector) as NodeListOf<T>;
    for (let index = 0; index < matches.length; index += 1) {
      out.push(matches[index] as T);
    }
  } catch {
    /* intentional: selector may be invalid in hostile DOM */
  }
}

/** Walk light DOM + open shadow roots (closed shadows stay opaque). Max 10 levels deep to prevent stack overflow. */
export function queryAllDeep<T extends Element = Element>(
  root: Document | ShadowRoot | Element,
  selector: string,
  _depth = 0
): T[] {
  const out: T[] = [];
  for (const pierced of collectPiercedRoots(root, Math.max(0, MAX_DEPTH - _depth))) {
    pushMatches<T>(pierced as ParentNode, selector, out);
  }
  return out;
}

/** Collect forms from document, open shadows, and same-origin iframes (including iframes inside shadow roots). */
export function collectFormsDeep(
  doc: Document = document,
  _depth = 0,
  visited = new Set<Document>()
): HTMLFormElement[] {
  if (_depth > MAX_DEPTH || visited.has(doc)) return [];
  visited.add(doc);
  const forms: HTMLFormElement[] = [];
  const iframes: HTMLIFrameElement[] = [];
  for (const pierced of collectPiercedRoots(doc, Math.max(0, MAX_DEPTH - _depth))) {
    pushMatches<HTMLFormElement>(pierced as ParentNode, 'form', forms);
    // Through shadow roots too, so a form inside a shadow-hosted iframe is found.
    pushMatches<HTMLIFrameElement>(pierced as ParentNode, 'iframe', iframes);
  }
  for (const frame of iframes) {
    try {
      const idoc = frame.contentDocument;
      if (idoc) forms.push(...collectFormsDeep(idoc, _depth + 1, visited));
    } catch {
      /* intentional: cross-origin iframe */
    }
  }
  // Dedupe
  return Array.from(new Set(forms));
}

/** Collect inputs deep (shadow + same-origin iframes, including iframes inside shadow roots). */
export function collectInputsDeep(
  root: Document | ShadowRoot | Element = document,
  _depth = 0,
  visited = new Set<Document>()
): Array<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement> {
  if (_depth > MAX_DEPTH) return [];
  if (root instanceof Document) {
    if (visited.has(root)) return [];
    visited.add(root);
  }

  const out: Array<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement> = [];
  const sel =
    'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="image"]), select, textarea';

  const frames: Element[] = [];
  for (const pierced of collectPiercedRoots(root, Math.max(0, MAX_DEPTH - _depth))) {
    pushMatches(pierced as ParentNode, sel, out);
    try {
      frames.push(...Array.from((pierced as ParentNode).querySelectorAll('iframe')));
    } catch {
      /* intentional: iframe walk teardown */
    }
  }

  if (root instanceof Document) {
    for (const frame of new Set(frames)) {
      try {
        const idoc = (frame as HTMLIFrameElement).contentDocument;
        if (idoc) out.push(...collectInputsDeep(idoc, _depth + 1, visited));
      } catch {
        /* intentional: cross-origin iframe */
      }
    }
  }

  return Array.from(new Set(out));
}
