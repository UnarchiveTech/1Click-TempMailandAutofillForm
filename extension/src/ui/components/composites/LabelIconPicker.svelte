<script lang="ts">
import { t } from 'svelte-i18n';
import Icon from '@/ui/components/icons/Icon.svelte';
import type { KnownIconName } from '@/ui/components/icons/icon-names.js';
import { controlSurface } from '@/utils/ui/row-surface.js';

let {
  value = $bindable<KnownIconName>('label'),
  name = '',
}: { value?: KnownIconName; name?: string } = $props();
const choices: { icon: KnownIconName; labelKey: string }[] = [
  { icon: 'label', labelKey: 'labelIcons.label' },
  { icon: 'star', labelKey: 'labelIcons.star' },
  { icon: 'mail', labelKey: 'labelIcons.mail' },
  { icon: 'person', labelKey: 'labelIcons.person' },
  { icon: 'shield', labelKey: 'labelIcons.shield' },
  { icon: 'warning', labelKey: 'labelIcons.warning' },
  { icon: 'schedule', labelKey: 'labelIcons.schedule' },
  { icon: 'description', labelKey: 'labelIcons.document' },
  { icon: 'image', labelKey: 'labelIcons.image' },
  { icon: 'code', labelKey: 'labelIcons.code' },
  { icon: 'localActivity', labelKey: 'labelIcons.ticket' },
  { icon: 'archive', labelKey: 'labelIcons.archive' },
];
</script>

<fieldset class="dialog-field min-w-0 mt-2" data-label-icon-picker>
  <legend class="dialog-field-label"
    >{$t('labelIcons.choose', { values: { name: name || $t('labelIcons.label') } })}</legend
  >
  <div class="grid gap-1" style="grid-template-columns: repeat(auto-fit, minmax(2.75rem, 1fr));">
    {#each choices as choice (choice.icon)}
      <button
        type="button"
        class="min-h-11 min-w-11 rounded-lg flex items-center justify-center text-md-on-surface {controlSurface(
          value === choice.icon
        )}"
        aria-label={$t(choice.labelKey)}
        title={$t(choice.labelKey)}
        aria-pressed={value === choice.icon}
        onclick={(event) => {
          event.stopPropagation();
          value = choice.icon;
        }}
      >
        <Icon name={choice.icon} class="w-5 h-5" />
      </button>
    {/each}
  </div>
</fieldset>
