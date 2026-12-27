<script lang="ts">
import { onMount } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import {
  applyFeatureModePatch,
  EXTENDED_FEATURES,
  type ExtendedFeature,
  type FeatureMode,
  type FeatureModePatch,
  hasFeature,
  PREVIEW_FEATURES,
  type PreviewFeature,
  saveFeatureMode,
  WEBSITE_ACCESS,
} from '@/features/settings/feature-mode.js';
import { featureMode } from '@/features/settings/feature-mode-store.js';
import { logError } from '@/utils/logger.js';

const descriptions: Record<ExtendedFeature, string> = {
  autofill: 'featureMode.autofillDescription',
  organize: 'featureMode.organizeDescription',
  activity: 'featureMode.activityDescription',
  automation: 'featureMode.automationDescription',
  advanced: 'featureMode.advancedDescription',
};
let draft = $state<FeatureModePatch | null>(null);
const selection = $derived(draft ? applyFeatureModePatch($featureMode, draft) : $featureMode);
let saving = $state(false);
let requesting = $state(false);
let accessGranted = $state(false);
let status = $state<'saved' | 'error' | 'denied' | null>(null);

onMount(() => {
  let mounted = true;
  const refresh = () => {
    void browser.permissions
      .contains(WEBSITE_ACCESS)
      .then((granted) => {
        if (mounted) accessGranted = granted;
      })
      .catch((error) => logError('Failed to check website access', error));
  };
  browser.permissions.onAdded?.addListener(refresh);
  browser.permissions.onRemoved?.addListener(refresh);
  refresh();
  return () => {
    mounted = false;
    browser.permissions.onAdded?.removeListener(refresh);
    browser.permissions.onRemoved?.removeListener(refresh);
  };
});

function selectMode(mode: FeatureMode['mode']) {
  draft = { ...draft, mode };
  status = null;
}

function selectFeature(feature: ExtendedFeature, selected: boolean) {
  draft = { ...draft, features: { ...draft?.features, [feature]: selected } };
  status = null;
}

function selectMinimalFeature(feature: PreviewFeature, selected: boolean) {
  draft = { ...draft, minimalFeatures: { ...draft?.minimalFeatures, [feature]: selected } };
  status = null;
}

async function save(event: SubmitEvent) {
  event.preventDefault();
  if (!draft || saving) return;
  saving = true;
  try {
    await saveFeatureMode(draft);
    draft = null;
    status = 'saved';
  } catch (error) {
    logError('Failed to save feature mode', error);
    status = 'error';
  } finally {
    saving = false;
  }
}

async function allowWebsiteAccess(event: MouseEvent) {
  event.stopPropagation();
  requesting = true;
  try {
    accessGranted = await browser.permissions.request(WEBSITE_ACCESS);
    status = accessGranted ? null : 'denied';
    if (accessGranted) {
      void browser.runtime
        .sendMessage({ type: 'ensureActiveTabAutofill' })
        .catch((error) => logError('Failed to start autofill in the active tab', error));
    }
  } catch (error) {
    logError('Failed to request website access', error);
    status = 'denied';
  } finally {
    requesting = false;
  }
}
</script>

<div
  class="rounded-xl bg-md-surface-container-low border border-md-outline-variant/20 p-3 space-y-2"
>
  <form onsubmit={save} class="space-y-2">
    <fieldset disabled={saving} class="min-w-0">
      <legend class="text-sm font-medium text-md-on-surface">{$t('featureMode.title')}</legend>
      <label class="flex items-start gap-2 py-2 cursor-pointer">
        <input
          type="radio"
          name="feature-mode"
          checked={selection.mode === 'minimal'}
          onchange={() => selectMode('minimal')}
        />
        <span
          ><span class="block text-sm font-medium">{$t('featureMode.minimal')}</span><span
            class="block text-xs text-md-on-surface-variant"
            >{$t('featureMode.minimalDescription')}</span
          ></span
        >
      </label>
      <label class="flex items-start gap-2 py-2 cursor-pointer">
        <input
          type="radio"
          name="feature-mode"
          checked={selection.mode === 'extended'}
          onchange={() => selectMode('extended')}
        />
        <span
          ><span class="block text-sm font-medium">{$t('featureMode.extended')}</span><span
            class="block text-xs text-md-on-surface-variant"
            >{$t('featureMode.extendedDescription')}</span
          ></span
        >
      </label>
      {#if selection.mode === 'extended'}
        <fieldset class="min-w-0 ps-4">
          <legend class="sr-only">{$t('featureMode.features')}</legend>
          {#each EXTENDED_FEATURES as feature (feature)}
            <label class="flex items-start gap-2 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={selection.features[feature]}
                onchange={(event) => selectFeature(feature, event.currentTarget.checked)}
              />
              <span class="text-sm">{$t(descriptions[feature])}</span>
            </label>
          {/each}
        </fieldset>
      {:else if PREVIEW_FEATURES.some((feature) => $featureMode.minimalFeatures?.[feature])}
        <fieldset class="min-w-0 ps-4">
          <legend class="sr-only">{$t('featureMode.features')}</legend>
          {#each PREVIEW_FEATURES.filter((feature) => $featureMode.minimalFeatures?.[feature]) as feature (feature)}
            <label class="flex items-start gap-2 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={selection.minimalFeatures?.[feature] === true}
                onchange={(event) => selectMinimalFeature(feature, event.currentTarget.checked)}
              />
              <span class="text-sm">{$t(descriptions[feature])}</span>
            </label>
          {/each}
        </fieldset>
      {/if}
    </fieldset>
    {#if draft}
      <button
        type="submit"
        class="md-action min-h-10 rounded-full px-4 bg-md-primary text-md-on-primary text-sm font-medium disabled:opacity-50"
        disabled={saving}
        onclick={(event) => event.stopPropagation()}>{$t('common.save')}</button
      >
    {/if}
  </form>
  {#if hasFeature($featureMode, 'autofill') && !accessGranted}
    <p class="text-xs text-md-on-surface-variant">{$t('featureMode.websiteAccessDescription')}</p>
    <button
      type="button"
      onclick={allowWebsiteAccess}
      disabled={requesting}
      class="md-action min-h-10 rounded-full px-4 bg-md-secondary-container text-md-on-secondary-container text-sm font-medium disabled:opacity-50"
      >{$t('featureMode.allowWebsiteAccess')}</button
    >
  {/if}
  <div role="status" class="text-sm">
    {#if status === 'saved'}{$t('common.saved')}
    {:else if status === 'error'}{$t('toasts.operationFailed')}
    {:else if status === 'denied'}{$t('diagnostics.siteAccessRequestFailed')}{/if}
  </div>
</div>

<style>
input {
  accent-color: var(--md-primary);
  inline-size: 1rem;
  block-size: 1rem;
  flex-shrink: 0;
  margin-block-start: 0.15rem;
}
</style>
