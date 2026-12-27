<script lang="ts">
import { t } from 'svelte-i18n';
import SettingCard from '@/ui/components/composites/SettingCard.svelte';
import Dropdown from '@/ui/components/primitives/Dropdown.svelte';
import { logError } from '@/utils/logger.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { mailTimeFormat } from '@/utils/time/mail-time-preference.js';
import { normalizeMailTimeFormat } from '@/utils/time/mail-timestamp.js';
import { toastStore } from '@/utils/ui/toastStore.js';

let busy = $state(false);
async function save(value: string | number) {
  busy = true;
  try {
    await writeWithRetry({ mailTimeFormat: normalizeMailTimeFormat(value) });
  } catch (error) {
    logError('Mail time format save failed', error);
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    busy = false;
  }
}
</script>

<SettingCard
  title={$t('mailTimestamp.format')}
  titleClass="text-sm font-bold text-md-on-surface"
  description={$t('mailTimestamp.formatHint')}
  descriptionClass="text-xs text-md-on-surface/60"
>
  <Dropdown
    value={$mailTimeFormat}
    disabled={busy}
    ariaLabel={$t('mailTimestamp.format')}
    options={[
      { value: '12', label: $t('mailTimestamp.hour12') },
      { value: '24', label: $t('mailTimestamp.hour24') },
    ]}
    onchange={(value) => void save(value)}
  />
</SettingCard>
