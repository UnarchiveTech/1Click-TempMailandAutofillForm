<script lang="ts">
import { t } from 'svelte-i18n';
import { validAddressLabel } from '@/utils/address/address-label.js';
import type { AddressLabel } from '@/utils/types.js';

let { label }: { label?: AddressLabel } = $props();
</script>

{#if validAddressLabel(label)}
  <span
    class="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-md-outline-variant/60 px-2 py-0.5 text-xs"
    title={$t('automation.addressLabel') + ' · ' + label.text}
  >
    <span
      class="h-2 w-2 shrink-0 rounded-full"
      style:background-color={label.color}
      aria-hidden="true"
    ></span>
    <span class="truncate">{label.text}</span>
  </span>
{/if}
