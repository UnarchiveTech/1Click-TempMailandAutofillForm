<script lang="ts">
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import Icon from '@/ui/components/icons/Icon.svelte';
import {
  type ScopedSearchFilter,
  scopedSearchFilters,
} from '@/utils/search/scoped-search-filters.js';
import { anchoredFlyout } from '@/utils/ui/anchored-flyout.js';
import { ELEVATION } from '@/utils/ui/elevation.js';
import { toastStore } from '@/utils/ui/toastStore.js';

let {
  scope,
  query,
  refinements,
  onApply,
}: {
  scope: string;
  query: string;
  refinements?: string;
  onApply: (filter: ScopedSearchFilter) => void;
} = $props();
let anchor = $state<HTMLButtonElement>();
let open = $state(false);
let filters = $state<ScopedSearchFilter[]>([]);
let name = $state('');
let busy = $state(false);
const panelId = $props.id();
const repository = $derived(scopedSearchFilters(scope));

$effect(() => {
  const current = repository;
  if (!open) return;
  let active = true;
  let updated = false;
  const handleChange: Parameters<typeof browser.storage.onChanged.addListener>[0] = (
    changes,
    area
  ) => {
    if (area !== 'local' || !(current.key in changes)) return;
    updated = true;
    filters = (changes[current.key]?.newValue as ScopedSearchFilter[] | undefined) ?? [];
  };
  browser.storage.onChanged.addListener(handleChange);
  void current
    .load()
    .then((items) => {
      if (active && !updated) filters = items;
    })
    .catch(() => {
      if (active && !updated) toastStore.error($t('toasts.operationFailed'));
    });
  return () => {
    active = false;
    browser.storage.onChanged.removeListener(handleChange);
  };
});

async function save() {
  if (busy || (!query.trim() && !refinements) || !name.trim()) return;
  busy = true;
  try {
    filters = await repository.save(name, query, refinements);
    name = '';
    toastStore.success($t('toasts.filterSaved'));
  } catch {
    toastStore.error($t('toasts.filterSaveFailed'));
  } finally {
    busy = false;
  }
}

async function remove(filter: ScopedSearchFilter) {
  if (busy) return;
  busy = true;
  try {
    filters = await repository.remove(filter.name);
  } catch {
    toastStore.error($t('toasts.filterDeleteFailed'));
  } finally {
    busy = false;
  }
}
</script>

<button
  bind:this={anchor}
  type="button"
  class="md-action flex size-8 shrink-0 items-center justify-center rounded-full border border-md-outline-variant text-md-on-surface-variant"
  aria-label={$t('inbox.savedFiltersAria')}
  title={$t('inbox.savedFiltersAria')}
  aria-expanded={open}
  aria-controls={open ? panelId : undefined}
  onclick={(event) => {
    event.stopPropagation();
    open = !open;
  }}><Icon name="star" class="size-4" /></button
>
{#if open}
  <section
    id={panelId}
    aria-label={$t('inbox.savedFiltersAria')}
    use:anchoredFlyout={{
      anchor: () => anchor ?? null,
      placement: 'bottom-end',
      onClose: () => {
        open = false;
      },
    }}
    class="w-64 max-h-64 overflow-auto rounded-xl border border-md-outline-variant bg-md-surface p-2 text-md-on-surface {ELEVATION.level2}"
  >
    {#if filters.length === 0}
      <p class="p-2 ui-support text-md-on-surface-variant">
        {$t('filtersManagement.noSavedFilters')}
      </p>
    {/if}
    {#each filters as filter (filter.name)}
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="md-action min-w-0 flex-1 truncate rounded-lg p-2 text-start ui-label"
          title={filter.query}
          onclick={(event) => {
            event.stopPropagation();
            open = false;
            onApply(filter);
            anchor?.focus();
          }}>{filter.name}</button
        >
        <button
          type="button"
          disabled={busy}
          class="md-action flex size-8 shrink-0 items-center justify-center rounded-lg text-md-error"
          aria-label={$t('filtersManagement.deleteFilter', { values: { name: filter.name } })}
          onclick={(event) => {
            event.stopPropagation();
            void remove(filter);
          }}><Icon name="delete" class="size-4" /></button
        >
      </div>
    {/each}
    {#if query.trim() || refinements}
      <form
        class="flex flex-wrap gap-1 border-t border-md-outline-variant pt-2"
        onsubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void save();
        }}
      >
        <input
          class="min-w-0 flex-1 rounded border border-md-outline-variant bg-md-surface p-1 ui-label"
          bind:value={name}
          maxlength={80}
          aria-label={$t('filtersManagement.filterName')}
          placeholder={$t('filtersManagement.filterName')}
        />
        <button
          type="submit"
          disabled={busy || !name.trim()}
          class="md-action rounded p-1 ui-label text-md-primary disabled:opacity-50"
          >{$t('filtersManagement.saveFilterAction')}</button
        >
      </form>
    {/if}
  </section>
{/if}
