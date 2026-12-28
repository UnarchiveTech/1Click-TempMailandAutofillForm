<script lang="ts">
import { t } from 'svelte-i18n';

let {
  compact = false,
  /** Show logo + product name (omit the two-line subtitle) */
  showTitle = false,
  /** Explicit glyph size for standalone branding; header density stays unchanged. */
  iconSize,
}: { compact?: boolean; showTitle?: boolean; iconSize?: number } = $props();

/** MD3 density: header uses 24dp icon; compact 20dp */
const showText = $derived(!compact || showTitle);
const showSubtitle = $derived(!compact && !showTitle);
/** The full lockup tightens on narrow surfaces to fit the header's 40% share. */
const iconSizeClass = $derived(
  compact ? 'h-5 w-5' : showSubtitle ? 'h-6 w-6 max-[30rem]:h-5 max-[30rem]:w-5' : 'h-6 w-6'
);
const textSizeClass = $derived(
  compact ? 'text-sm' : showSubtitle ? 'text-base max-[30rem]:text-sm' : 'text-base'
);
</script>

<!-- Horizontal lockup: icon + product name + vertical divider + two-line tagline. -->
<div class="flex min-w-0 items-center transition-all duration-300 ease-out min-h-0">
  <img
    src={(iconSize ?? 0) > 48 ? './icons/icon128.png' : './icons/icon48.png'}
    width="24"
    height="24"
    alt=""
    class="shrink-0 transition-all duration-300 ease-out {iconSizeClass}"
    style:width={iconSize === undefined ? undefined : `${iconSize}px`}
    style:height={iconSize === undefined ? undefined : `${iconSize}px`}
  />
  {#if showText}
    <span
      class="ms-0.5 shrink-0 font-bold text-md-on-surface font-[system-ui,sans-serif] tracking-tight leading-none
        {textSizeClass}">AltBox</span
    >
  {/if}
  {#if showSubtitle}
    <span
      class="w-px shrink-0 self-stretch min-h-[1.25rem] bg-md-outline-variant mx-1.5 max-[30rem]:mx-0.5 max-[19rem]:hidden"
      aria-hidden="true"
    ></span>
    <span
      class="min-w-0 text-start text-md-on-surface-variant font-[system-ui,sans-serif] text-label-sm leading-tight font-semibold max-[30rem]:text-[0.625rem] max-[19rem]:hidden"
      ><span class="block truncate">{$t('actionTitle.logoTempMail')}</span><span
        class="block truncate">{$t('actionTitle.logoFormAutofill')}</span
      ></span
    >
  {/if}
</div>
