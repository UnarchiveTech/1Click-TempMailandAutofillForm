import { onMount } from 'svelte';
import { readable } from 'svelte/store';
import { browser } from 'wxt/browser';

export const uiAnimations = readable(true, (set) => {
  let live = true;
  let changed = false;
  const apply = (enabled: boolean) => {
    document.documentElement.toggleAttribute('data-ui-motion-off', !enabled);
    set(enabled);
  };
  const onChanged: Parameters<typeof browser.storage.onChanged.addListener>[0] = (
    changes,
    area
  ) => {
    if (area !== 'local' || !changes.uiAnimations) return;
    changed = true;
    apply(changes.uiAnimations.newValue !== false);
  };
  browser.storage.onChanged.addListener(onChanged);
  void browser.storage.local
    .get('uiAnimations')
    .then((data) => {
      if (live && !changed) apply(data.uiAnimations !== false);
    })
    .catch(() => {});
  return () => {
    live = false;
    browser.storage.onChanged.removeListener(onChanged);
  };
});

/** A reactive view of the operating system's reduced-motion preference. */
export function useReducedMotion() {
  let reducedMotion = $state(false);
  let appAnimations = $state(true);

  onMount(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotion = query.matches;
    };

    const unsubscribe = uiAnimations.subscribe((enabled) => (appAnimations = enabled));
    sync();
    query.addEventListener('change', sync);
    return () => {
      unsubscribe();
      query.removeEventListener('change', sync);
    };
  });

  return {
    get enabled() {
      return reducedMotion || !appAnimations;
    },
  };
}
