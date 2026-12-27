<script lang="ts">
import { t } from 'svelte-i18n';
import type { RuleTiming } from '@/features/automation/engine.js';
import { Checkbox, Dropdown, InputField } from '@/ui/components/primitives';
import { PORTAL_Z } from '@/utils/ui/portal-layers.js';

let { timing = $bindable(), target }: { timing: RuleTiming; target?: 'site' | 'address' } =
  $props();

function updateWindow(boundary: 'from' | 'until', value: string) {
  const next = { from: '', until: '', ...timing.activeWindow, [boundary]: value };
  timing.activeWindow = next.from || next.until ? next : undefined;
}
</script>

<div class="grid min-w-0 gap-2 sm:grid-cols-2">
  <InputField
    type="number"
    min={1}
    max={120}
    label={$t('automation.ruleQuota')}
    bind:value={timing.maxPerHour}
  />
  <InputField
    type="number"
    min={1}
    max={1440}
    label={$t('automation.ruleCooldown')}
    bind:value={timing.cooldownMinutes}
  />
  <InputField
    label={$t('automation.ruleWindowStart')}
    placeholder={$t('automation.scheduleTimePlaceholder')}
    value={timing.activeWindow?.from ?? ''}
    oninput={(event) => updateWindow('from', event.currentTarget.value)}
  />
  <InputField
    label={$t('automation.ruleWindowEnd')}
    placeholder={$t('automation.scheduleTimePlaceholder')}
    value={timing.activeWindow?.until ?? ''}
    oninput={(event) => updateWindow('until', event.currentTarget.value)}
  />
  <label class="flex items-center gap-2 ui-label">
    <Checkbox
      checked={timing.oncePerDay === true}
      onchange={(event) => {
        timing.oncePerDay = event.currentTarget.checked ? true : undefined;
        if (timing.oncePerDay) timing.onceScope = undefined;
      }}
    />
    {$t('automation.oncePerUtcDay')}
  </label>
  {#if target}
    <Dropdown
      label={$t('automation.oncePer')}
      value={timing.onceScope ?? ''}
      zIndex={PORTAL_Z.dialogMenu}
      options={[
        { value: '', label: $t('automation.previewNoLabels') },
        {
          value: 'target-day',
          label: $t(target === 'site' ? 'automation.onceSiteDay' : 'automation.oncePerDay'),
        },
        {
          value: 'target',
          label: $t(target === 'site' ? 'automation.onceSite' : 'automation.oncePerInbox'),
        },
        { value: 'revision', label: $t('automation.onceRevision') },
      ]}
      onchange={(value) => {
        timing.onceScope =
          value === 'target-day' || value === 'target' || value === 'revision' ? value : undefined;
        if (timing.onceScope) timing.oncePerDay = undefined;
      }}
    />
  {/if}
</div>
