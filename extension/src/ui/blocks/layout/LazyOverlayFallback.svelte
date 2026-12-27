<script lang="ts">
import { t } from 'svelte-i18n';
import ViewFallback from '@/ui/blocks/layout/ViewFallback.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';

let { failed, onClose }: { failed: boolean; onClose: () => void } = $props();
</script>

<ModalDialog
  open={true}
  title={failed ? $t('errors.viewLoadFailed') : $t('common.loading')}
  {onClose}
  maxWidth="sm"
>
  <ViewFallback {failed} />
</ModalDialog>
