/**
 * lazy-view.svelte.ts
 *
 * Dynamic-import wrapper for view components. Views are the heaviest part of
 * the popup/sidepanel/app shell bundle; statically importing all of them from
 * AppLayout forced every entrypoint to download the entire UI graph up front
 * (the 1.3 MB "styles" shell chunk). Loading views via `import()` splits each
 * view into its own parallel-fetchable, individually cacheable chunk so the
 * shell's own parse/render path is decoupled from the view graph.
 * Imports begin when a rendered branch first reads the component/failed
 * property. Unused sibling views do not compete with the current page's boot.
 *
 * Usage (in a .svelte component):
 *
 *   const mailbox = loadLazyComponent(() => import('@/ui/views/mailbox/MailboxView.svelte'));
 *
 *   {#if mailbox.component}
 *     {@const MailboxViewCmp = mailbox.component}
 *     <MailboxViewCmp {...props} />
 *   {:else}
 *     <ViewFallback failed={mailbox.failed} />
 *   {/if}
 *
 * The component type is inferred from the loader, so the capitalized
 * `{@const}` alias keeps full prop type checking at the call site (same trick
 * as `QrDialogComponentType` in the shell overlays).
 *
 * Once consumed, the import remains shared by this state object. Remounts also
 * benefit from the browser's module cache; first visits retain ViewFallback.
 */

import { createLazyComponentState, type LazyComponentState } from '@/utils/ui/lazy-component.js';

export type { LazyComponentState };

/**
 * Bind a deferred import to reactive state. Both accessors read that proxy in
 * the caller's reactive context, so completion updates the existing template.
 */
export function loadLazyComponent<T>(loader: () => Promise<{ default: T }>): LazyComponentState<T> {
  const state = $state<{ component: T | null; failed: boolean }>({
    component: null,
    failed: false,
  });
  return createLazyComponentState(loader, state);
}
