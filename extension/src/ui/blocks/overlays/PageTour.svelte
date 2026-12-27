<script lang="ts">
import { onMount, tick, untrack } from 'svelte';
import { browser } from 'wxt/browser';
import {
  PAGE_TOUR_HISTORY_KEY,
  PAGE_TOUR_VERSION,
  pageTour,
} from '@/features/product-tour/page-tours.js';
import type { AutofillTab, OrganizeTab, View } from '@/features/types/view-types.js';
import LazyOverlayFallback from '@/ui/blocks/layout/LazyOverlayFallback.svelte';
import { loadLazyComponent } from '@/ui/blocks/layout/lazy-view.svelte.js';
import { logError } from '@/utils/logger.js';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';

let {
  currentView,
  section,
  ready,
  blocked,
}: {
  currentView: View;
  section?: AutofillTab | OrganizeTab;
  ready: boolean;
  blocked: boolean;
} = $props();
let loaded = $state(false);
let demo = $state(false);
let pendingOverview = $state(false);
let history = $state<Record<string, number>>({});
let openId = $state('');
const productTour = loadLazyComponent(() => import('./ProductTour.svelte'));
const guide = $derived(pageTour(currentView, section));

function readHistory(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(([, version]) => typeof version === 'number')
  );
}
onMount(() => {
  if (document.body.dataset.webDemo === 'true') return;
  let disposed = false;
  let changed = false;
  const apply = (stored: Record<string, unknown>) => {
    history = readHistory(stored[PAGE_TOUR_HISTORY_KEY]);
    demo = stored.demoMode === true;
    pendingOverview = stored.pendingProductTour === true;
    loaded = true;
  };
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'local') return;
    if (changes[PAGE_TOUR_HISTORY_KEY]) {
      changed = true;
      history = readHistory(changes[PAGE_TOUR_HISTORY_KEY].newValue);
    }
    if (changes.demoMode) {
      changed = true;
      demo = changes.demoMode.newValue === true;
    }
    if (changes.pendingProductTour) {
      changed = true;
      pendingOverview = changes.pendingProductTour.newValue === true;
    }
  };
  browser.storage.onChanged.addListener(listener);
  void browser.storage.local
    .get([PAGE_TOUR_HISTORY_KEY, 'demoMode', 'pendingProductTour'])
    .then((stored) => {
      if (!disposed) {
        if (changed)
          return browser.storage.local
            .get([PAGE_TOUR_HISTORY_KEY, 'demoMode', 'pendingProductTour'])
            .then((fresh) => {
              if (!disposed) apply(fresh);
            });
        apply(stored);
      }
    })
    .catch((error) => logError('Failed to load page guide history', error));
  return () => {
    disposed = true;
    browser.storage.onChanged.removeListener(listener);
  };
});

$effect(() => {
  const { id } = guide;
  if (!loaded || !ready || blocked || demo || pendingOverview) {
    openId = '';
    return;
  }
  if (untrack(() => openId) === id) return;
  openId = '';
  if (untrack(() => history[id]) === PAGE_TOUR_VERSION) return;
  let cancelled = false;
  let checking = false;
  let observer: MutationObserver | undefined;
  const show = async () => {
    if (checking || cancelled) return;
    await tick();
    if (cancelled || document.querySelector('[aria-modal="true"]')) return;
    checking = true;
    try {
      const claimed = await withLock('page_tour_history_lock', async () => {
        const stored = await browser.storage.local.get([PAGE_TOUR_HISTORY_KEY]);
        const current = readHistory(stored[PAGE_TOUR_HISTORY_KEY]);
        if (current[id] === PAGE_TOUR_VERSION || cancelled) return false;
        await writeWithRetry({ [PAGE_TOUR_HISTORY_KEY]: { ...current, [id]: PAGE_TOUR_VERSION } });
        return true;
      });
      if (!cancelled) {
        observer?.disconnect();
        if (claimed) openId = id;
      }
    } catch (error) {
      logError('Failed to save page guide history', error);
    } finally {
      checking = false;
    }
  };
  // Wait for a lazy view to render and for existing dialogs to close. No timer
  // or observer survives navigation. Demo has explicit manual replay instead.
  observer = new MutationObserver(() => {
    void show();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  void show();
  return () => {
    cancelled = true;
    observer?.disconnect();
  };
});
</script>

{#if openId === guide.id || productTour.resolved}
  {#if productTour.component}
    {@const ProductTour = productTour.component}
    <ProductTour
      open={openId === guide.id}
      steps={guide.steps}
      {currentView}
      onComplete={() => {
        openId = '';
      }}
      onSkip={() => {
        openId = '';
      }}
    />
  {:else if openId === guide.id}<LazyOverlayFallback
      failed={productTour.failed}
      onClose={() => (openId = '')}
    />{/if}
{/if}
