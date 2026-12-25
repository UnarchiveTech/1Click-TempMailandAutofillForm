<!-- Approval prompt for a website agent's `create_temp_email` request. -->
<script lang="ts">
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import ConfirmDialog from '@/ui/blocks/dialogs/ConfirmDialog.svelte';
import {
  readWebmcpCreateRequest,
  WEBMCP_CREATE_REQUEST_KEY,
  type WebmcpCreateRequest,
} from '@/utils/browser/webmcp-create-approval.js';
import { logError } from '@/utils/logger.js';

let request = $state<WebmcpCreateRequest | null>(null);

async function refresh(): Promise<void> {
  try {
    request = await readWebmcpCreateRequest();
  } catch (error) {
    logError('Failed to read the pending WebMCP request', error);
  }
}

$effect(() => {
  void refresh();
  const onChange = (changes: Record<string, unknown>, area: string) => {
    if (area === 'session' && WEBMCP_CREATE_REQUEST_KEY in changes) void refresh();
  };
  browser.storage.onChanged?.addListener(onChange);
  return () => browser.storage.onChanged?.removeListener(onChange);
});

function answer(id: string, approved: boolean): void {
  request = null;
  void browser.runtime
    .sendMessage({ type: 'resolveWebmcpCreate', requestId: id, approved })
    .catch((error: unknown) => logError('Failed to answer the WebMCP request', error));
}

// ConfirmDialog calls onClose after onConfirm too, so only the first answer counts.
const dialog = $derived.by(() => {
  const current = request;
  if (!current) return null;
  return {
    title: $t('diagnostics.webMcpCreateTitle') as string,
    message: $t('diagnostics.webMcpCreateMessage', { values: { site: current.host } }) as string,
    confirmLabel: $t('diagnostics.webMcpCreateAllow') as string,
    onConfirm: () => answer(current.id, true),
  };
});
</script>

<ConfirmDialog
  confirmDialog={dialog}
  onClose={() => {
    if (request) answer(request.id, false);
  }}
/>
