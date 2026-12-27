<script lang="ts">
import { onDestroy } from 'svelte';
import { locale, t } from 'svelte-i18n';
import { ELEVATION } from '@/utils/ui/elevation.js';
import { endItemDrag, itemDrag } from '@/utils/ui/item-drag.js';
import { PORTAL_Z_CLASS, portalDialogAction } from '@/utils/ui/portal-layers.js';

const listFormat = $derived(new Intl.ListFormat($locale || 'en', { style: 'short', type: 'unit' }));
const names = $derived.by(() => {
  if (!$itemDrag) return '';
  const labels = $itemDrag.items.slice(0, 2).map((item) => item.label);
  const text = listFormat.format(labels);
  const extra = $itemDrag.items.length - labels.length;
  return extra ? `${text} ${$t('common.plusN', { values: { n: extra } })}` : text;
});
const message = $derived(
  !$itemDrag
    ? ''
    : $itemDrag.mode === 'action'
      ? $t('dragFeedback.action', { values: { action: $itemDrag.target, items: names } })
      : $itemDrag.mode === 'move'
        ? $t('dragFeedback.move', { values: { target: $itemDrag.target, items: names } })
        : $itemDrag.mode === 'before'
          ? $t('dragFeedback.before', { values: { target: $itemDrag.target, items: names } })
          : $itemDrag.mode === 'invalid'
            ? $t('dragFeedback.invalid', { values: { items: names } })
            : $t('dragFeedback.selected', { values: { items: names } })
);
onDestroy(endItemDrag);
</script>

{#if $itemDrag}
  <div
    use:portalDialogAction
    role="status"
    aria-live="polite"
    data-item-drag-feedback
    class="fixed {PORTAL_Z_CLASS.tooltip} pointer-events-none rounded-lg bg-md-inverse-surface text-md-inverse-on-surface px-2 py-1.5 ui-label {ELEVATION.level2} break-words"
    style:left={`clamp(8px, ${$itemDrag.x + 14}px, calc(100vw - 248px))`}
    style:top={`clamp(8px, ${$itemDrag.y + 18}px, calc(100vh - 80px))`}
    style:max-width="min(240px, calc(100vw - 16px))"
  >
    {message}
  </div>
{/if}
