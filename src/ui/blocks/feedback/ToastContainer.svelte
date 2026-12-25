<script lang="ts">
import { NAV_FAB_SIZE_PX, NAV_FLOAT_BOTTOM_PX, NAV_FLOAT_INSET_PX } from '@/utils/ui/nav-layout.js';
import { PORTAL_Z_CLASS } from '@/utils/ui/portal-layers';
import { toastStore } from '@/utils/ui/toastStore';
import ToastComponent from './Toast.svelte';
import type { Toast } from './toast-types.js';

let { demoModeActive = false }: { demoModeActive?: boolean } = $props();
let toasts = $derived($toastStore);
let visibleToasts = $derived(toasts.slice(-3));

function handleClose(id: string) {
  toastStore.remove(id);
}
</script>

<!--
  Bottom-right of the email list area (above floating nav + multi-row strips).
  Avoid full-width so toasts never cover the bottom strip stack.
-->
<div
  data-toast-container
  class="absolute {PORTAL_Z_CLASS.toast} flex flex-col items-end gap-1.5 pointer-events-none"
  style="inset-inline-end: {NAV_FLOAT_INSET_PX}px; max-width: min(320px, calc(100% - {NAV_FLOAT_INSET_PX * 2}px)); bottom: calc(env(safe-area-inset-bottom, 0px) + {NAV_FLOAT_BOTTOM_PX + NAV_FAB_SIZE_PX + 8 + (demoModeActive ? 36 : 0)}px);"
>
  {#each visibleToasts as toast (toast.id)}
    <ToastComponent {toast} onClose={handleClose} />
  {/each}
</div>
