import { forEachElement } from '@/utils/dom/element-walk.js';
import { domainsShareRegistrableSite, domainsShareSiteBoundary } from '@/utils/validation.js';

/** Restore SPA history methods after the content script is torn down. */
export function restoreHistoryMethods(
  historyObject: Pick<History, 'pushState' | 'replaceState'>,
  originalPushState: History['pushState'],
  originalReplaceState: History['replaceState']
): void {
  if (historyObject.pushState !== originalPushState) {
    historyObject.pushState = originalPushState;
  }
  if (historyObject.replaceState !== originalReplaceState) {
    historyObject.replaceState = originalReplaceState;
  }
}

/**
 * True when this frame contains an auth surface worth handling.
 * With allFrames enabled, form-less frames (ads, analytics) must NOT answer
 * message handlers first - otherwise a race could surface a false
 * "no form found" error even though the real frame handled the request.
 */
export function hasAuthSurface(): boolean {
  try {
    return !!document.querySelector(
      'input[type="email"], input[type="password"], input[type="tel"], ' +
        'input[autocomplete="email"], input[autocomplete="one-time-code"]'
    );
  } catch {
    return true;
  }
}

/** How long a top frame without a surface waits before answering "no form". */
export const NO_SURFACE_REPLY_DELAY_MS = 600;

/**
 * True for the top frame and frames of the same site as the tab. A broadcast
 * fill request must not write identity, email or password into a third-party
 * frame (ad, newsletter widget). Fails closed when the tab's host is unknown.
 */
export function isSameSiteAsTop(win: Window = window): boolean {
  if (win.self === win.top) return true;
  let topHost = '';
  try {
    topHost = win.top?.location.hostname || '';
  } catch {
    // Cross-origin. ancestorOrigins (Chromium, Safari) still names the tab.
    const ancestors = win.location.ancestorOrigins;
    const origin = ancestors?.[ancestors.length - 1];
    try {
      topHost = origin ? new URL(origin).hostname : '';
    } catch {
      return false;
    }
  }
  const host = win.location.hostname;
  return !!topHost && !!host && (host === topHost || domainsShareRegistrableSite(host, topHost));
}

/** Every Nth consecutive form-surface miss deep-scans once, so shadow-hosted
 * auth surfaces (invisible to the light-DOM probe) still recover (~60s at 4s
 * ticks). Exported so tests can pin the amortization contract. */
export const AUTH_PROBE_DEEP_SCAN_INTERVAL = 15;

/**
 * Sound superset of hasAuthSurface() used by the 4s form-watch tick's idle
 * bail. findSignupForm() acts on more than auth inputs - email-signal text
 * fields ("newsletter"-style forms) and progressive containers whose step
 * inputs may live inside shadow roots - and the scan paths are deliberately
 * NOT gated on hasAuthSurface(). So the tick may only bail when the light DOM
 * holds NO form element and NO fillable field at all; shadow-hosted surfaces
 * recover via the amortized deep scan instead. Stays `true` when the DOM
 * cannot be probed (hostile frames), so a failed query never disables the
 * loop.
 */
export function hasAuthOrFormSurface(): boolean {
  try {
    return !!document.querySelector('form, input, select, textarea');
  } catch {
    return true;
  }
}

const SURFACE_SELECTOR = 'form, input, select, textarea';

/**
 * Include open shadow roots when checking for a surface in an idle frame.
 *
 * Discovery is the shared allocation-free pointer walk: `querySelectorAll('*')`
 * had to build a NodeList entry for every element, which cost ~8 ms per call on
 * a 15 k-node document and made this search ~40 % of the content script's
 * main-thread time in idle frames.
 */
export function hasAuthOrFormSurfaceDeep(
  initialRoot: Document | ShadowRoot | Element = document,
  selector: string = SURFACE_SELECTOR
): boolean {
  try {
    const roots: Array<Document | ShadowRoot | Element> = [initialRoot];
    while (roots.length > 0) {
      const root = roots.pop();
      if (!root) continue;
      if ('shadowRoot' in root && root.shadowRoot) roots.push(root.shadowRoot);
      if (root.querySelector(selector)) return true;
      forEachElement(root, (element) => {
        if (element.shadowRoot) roots.push(element.shadowRoot);
      });
    }
    return false;
  } catch {
    // A hostile document should keep the autofill runtime available.
    return true;
  }
}

/** A field autofill or code filling could use: not a search box or a toggle. */
const FILLABLE_SELECTOR = `input${[
  'hidden',
  'search',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'file',
  'image',
]
  .map((type) => `:not([type="${type}" i])`)
  .join('')}:not([role="searchbox"]):not([name="q"]):not([name*="search" i])`;

/**
 * Whether a page is worth loading the autofill runtime for on its own. An
 * explicit fill request still uses the broader surface check.
 */
export function needsAutofillRuntime(): boolean {
  return hasAuthOrFormSurfaceDeep(document, FILLABLE_SELECTOR);
}

/** The extension's own injected UI never counts as a page surface. */
function isExtensionOwned(element: Element): boolean {
  return (
    element.id.includes('oneclick') ||
    element.classList.contains('oneclick-autofill-btn') ||
    element.hasAttribute('data-oneclick-injected')
  );
}

/** A changed field itself, its containing subtree, or an added open shadow host. */
export function nodeHasFormSurface(node: Node): boolean {
  if (node.nodeType !== 1) return false;
  const element = node as Element;
  if (isExtensionOwned(element)) return false;
  return element.matches(SURFACE_SELECTOR) || hasAuthOrFormSurfaceDeep(element);
}

/**
 * Cheap probe for a node that just arrived in the document: the node itself, a
 * surface anywhere in its own light subtree, or a surface in its OWN open
 * shadow root. It does not descend into shadow hosts found inside the subtree.
 *
 * `nodeHasFormSurface()` pays that descent for every added node - it walked the
 * whole arriving subtree looking for hosts, then each host's root. A container
 * holding a shadow-hosted form and appended every frame made that a per-frame
 * document-scale walk. A form nested deeper than the node's own shadow root is
 * still found by the scheduled scan (`findSignupForm`/`queryAllDeep`, which
 * pierce every root), and by the 4 s form-watch tick - so the runtime's childList
 * path uses this cheaper answer and the deep walk stays for the gate script's
 * one-shot boot decision.
 */
export function nodeHasFormSurfaceShallow(node: Node): boolean {
  if (node.nodeType !== 1) return false;
  const element = node as Element;
  if (isExtensionOwned(element)) return false;
  if (element.matches(SURFACE_SELECTOR)) return true;
  if (element.querySelector(SURFACE_SELECTOR) !== null) return true;
  const shadow = element.shadowRoot;
  return shadow !== null && shadow.querySelector(SURFACE_SELECTOR) !== null;
}

/**
 * The changed element itself is a surface - no subtree walk.
 *
 * An attribute record cannot insert nodes, so any surface it "reveals" already
 * existed in the subtree before it: the deep walk there answers a question the
 * record cannot change, and it ran for every non-surface target a framework
 * touches (measured at ~8.8 ms per 18 k records on a class/style churn).
 * Revealed subtrees still arrive as childList records, which keep the deep path.
 */
function isSurfaceAttributeTarget(node: Node): boolean {
  if (node.nodeType !== 1) return false;
  const element = node as Element;
  return !isExtensionOwned(element) && element.matches(SURFACE_SELECTOR);
}

/**
 * Detached element used to parse a previous inline style, one per document
 * (a WeakMap, so an iframe's scratch element dies with its document).
 *
 * The observer asks this per style record - a class/style animation produces
 * hundreds per frame - and allocating a <span> per record was measurable on the
 * main thread, while the parse only needs one element repeatedly reused.
 */
const styleScratchByDocument = new WeakMap<Document, HTMLElement>();

function previousStyleOf(element: HTMLElement, cssText: string): CSSStyleDeclaration {
  const doc = element.ownerDocument;
  let scratch = styleScratchByDocument.get(doc);
  if (!scratch) {
    scratch = doc.createElement('span');
    styleScratchByDocument.set(doc, scratch);
  }
  scratch.style.cssText = cssText;
  return scratch.style;
}

/** Ignore extension padding/position writes; only CSS visibility affects discovery. */
export function isFormSurfaceAttributeChange(
  mutation: Pick<MutationRecord, 'type' | 'target' | 'attributeName' | 'oldValue'>
): boolean {
  if (mutation.type !== 'attributes' || !isSurfaceAttributeTarget(mutation.target)) return false;
  if (mutation.attributeName !== 'style') return true;
  const element = mutation.target as HTMLElement;
  const previous = previousStyleOf(element, mutation.oldValue || '');
  return ['display', 'visibility', 'opacity', 'content-visibility'].some(
    (property) => previous.getPropertyValue(property) !== element.style.getPropertyValue(property)
  );
}

export function isTabRelatedToOtp(currentDomain: string, senderEmail: string): boolean {
  const currentHost = currentDomain.trim().toLowerCase().replace(/\.$/, '');
  // Prefer the actual address in a mailto link or angle-bracketed From field.
  // A display name can contain an arbitrary @domain and must not establish
  // the sender's site.
  // Both are anchored at the end: a quoted display name may embed its own
  // `<...>` or mailto link before the real address.
  const mailtoAddress = senderEmail.match(
    /\[[^\]]*\]\(mailto:([^?\s)]+)(?:\?[^)]*)?\)\s*>?\s*$/i
  )?.[1];
  const angleAddress = senderEmail.match(/<([^<>]+)>\s*$/)?.[1];
  const address = (mailtoAddress ?? angleAddress ?? senderEmail).trim().toLowerCase();
  const emailDomainMatch = address.match(/^[^@\s<>]+@([^>\s,;:()[\]]+)/);
  if (!currentHost || !emailDomainMatch) return false;
  const senderHost = emailDomainMatch[1].trim().toLowerCase().replace(/\.$/, '');
  return !!senderHost && domainsShareSiteBoundary(currentHost, senderHost);
}
