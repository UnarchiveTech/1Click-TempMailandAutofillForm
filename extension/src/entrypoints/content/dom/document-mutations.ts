/**
 * One document-wide MutationObserver, shared by every runtime feature that
 * watches the whole page.
 *
 * Three features used to observe the same subtree independently - the surface
 * scan (`content-runtime.ts`), the disposable-hint scan and the shadow-host
 * guard (`shadow-dom.ts`) - so every batch the page produced was queued in
 * three record lists and delivered to three callbacks. Measured on the fixture
 * with 5 k extra nodes and one extension-owned node appended/removed per frame,
 * 120 batches cost 9.5 ms of runtime self time; the disposable scan's callback
 * alone was 4.9 ms of it for two records it then skipped.
 *
 * Subscribers share the observer and one delivery loop. A subscriber receives
 * the batch once, as queued (attribute records are included when any subscriber
 * asked for them), so it must check `record.type` itself.
 *
 * The gate script (`index.ts`) keeps its own observer: it runs before the
 * runtime bundle exists and retires when the runtime takes over.
 */

export type DocumentMutationListener = (records: MutationRecord[]) => void;

interface DocumentMutationSubscription {
  deliver: DocumentMutationListener;
  /** Watch the attributes a surface change can hide behind (with old values). */
  attributes: boolean;
}

/** The attribute set the surface scan filters on; shared so one observer serves. */
const SURFACE_ATTRIBUTES = [
  'hidden',
  'inert',
  'disabled',
  'readonly',
  'type',
  'autocomplete',
  'style',
  'class',
] as const;

const subscriptions = new Set<DocumentMutationSubscription>();
let observer: MutationObserver | null = null;
let observerWatchesAttributes = false;

function needsAttributes(): boolean {
  for (const subscription of subscriptions) {
    if (subscription.attributes) return true;
  }
  return false;
}

function startObserver(attributes: boolean): void {
  if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
  const root = document.documentElement ?? document;
  observerWatchesAttributes = attributes;
  observer = new MutationObserver((records: MutationRecord[]) => {
    // Mutating `subscriptions` inside a delivery is safe: a subscriber that
    // unsubscribes (or is torn down) is simply not visited again.
    for (const subscription of subscriptions) subscription.deliver(records);
  });
  try {
    observer.observe(
      root,
      attributes
        ? {
            childList: true,
            subtree: true,
            attributes: true,
            attributeOldValue: true,
            attributeFilter: [...SURFACE_ATTRIBUTES],
          }
        : { childList: true, subtree: true }
    );
  } catch {
    // A hostile document must not break the caller; feature code degrades to
    // its polling paths.
    observer.disconnect();
    observer = null;
  }
}

/** Recreate the observer only when the watched attribute set must change. */
function syncObserver(): void {
  if (typeof document === 'undefined') return;
  if (subscriptions.size === 0) {
    observer?.disconnect();
    observer = null;
    return;
  }
  const attributes = needsAttributes();
  if (observer && observerWatchesAttributes === attributes) return;
  observer?.disconnect();
  startObserver(attributes);
}

/**
 * Watch the document; returns an unsubscribe function.
 *
 * `attributes` opts this document into the surface attribute filter. The
 * observer is recreated when the set of wanted options changes, so a
 * childList-only subscriber pays no attribute observation once the surface scan
 * has unsubscribed.
 */
export function observeDocumentMutations(
  deliver: DocumentMutationListener,
  options: { attributes?: boolean } = {}
): () => void {
  const subscription: DocumentMutationSubscription = {
    deliver,
    attributes: options.attributes === true,
  };
  subscriptions.add(subscription);
  syncObserver();
  return () => {
    if (!subscriptions.delete(subscription)) return;
    syncObserver();
  };
}
