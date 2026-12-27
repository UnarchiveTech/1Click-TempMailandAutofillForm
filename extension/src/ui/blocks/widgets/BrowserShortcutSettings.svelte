<script lang="ts">
import { onMount } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import ButtonGroup from '@/ui/components/composites/ButtonGroup.svelte';
import SettingCard from '@/ui/components/composites/SettingCard.svelte';
import { Btn, InputField } from '@/ui/components/primitives';
import { getBrowserDetails } from '@/utils/browser/browser-details.js';
import { logError } from '@/utils/logger.js';
import { toastStore } from '@/utils/ui/toastStore.js';

type Command = { name: string; description?: string; shortcut?: string };
const commandsApi = browser.commands as typeof browser.commands & {
  update?: (command: { name: string; shortcut: string }) => Promise<void>;
};
let commands = $state<Command[]>([]);
let drafts = $state<Record<string, string>>({});
let saving = $state(false);
let chromium = $state(false);
const canUpdate = typeof commandsApi?.update === 'function';

async function reload() {
  try {
    const registered = typeof commandsApi?.getAll === 'function' ? await commandsApi.getAll() : [];
    commands = registered.flatMap((command) =>
      command.name ? [{ ...command, name: command.name }] : []
    );
    drafts = Object.fromEntries(commands.map((command) => [command.name, command.shortcut ?? '']));
  } catch (error) {
    logError('Failed to load browser shortcuts', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}
async function save(name: string) {
  if (!commandsApi.update || saving) return;
  saving = true;
  try {
    await commandsApi.update({ name, shortcut: drafts[name].trim() });
    await reload();
    toastStore.success($t('common.saved'));
  } catch (error) {
    logError('Failed to update browser shortcut', error);
    toastStore.error($t('toasts.settingsSaveFailed'));
  } finally {
    saving = false;
  }
}
async function openBrowserSettings() {
  try {
    await browser.tabs.create({ url: 'chrome://extensions/shortcuts' });
  } catch (error) {
    logError('Failed to open browser shortcut settings', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}
onMount(() => {
  void reload();
  void getBrowserDetails()
    .then((details) => {
      chromium = details.chromiumVersion !== null;
    })
    .catch((error) => logError('Failed to identify shortcut settings support', error));
});
</script>

<SettingCard
  title={$t('keyboardShortcuts.browserTitle')}
  description={$t('keyboardShortcuts.browserHint')}
>
  {#each commands as command (command.name)}
    {#if command.name}
      <div class="flex flex-col gap-2 min-w-0">
        {#if canUpdate}
          <InputField
            label={command.description || command.name}
            value={drafts[command.name]}
            oninput={(event) => {
              drafts[command.name] = event.currentTarget.value;
            }}
            disabled={saving}
          />
          <ButtonGroup tier="XS"
            ><Btn
              label={$t('common.save')}
              onclick={() => void save(command.name)}
              disabled={saving || drafts[command.name] === (command.shortcut ?? '')}
            /></ButtonGroup
          >
        {:else}
          <div class="flex items-center justify-between gap-2 text-sm">
            <span>{command.description || command.name}</span>
            <kbd class="text-xs font-mono shrink-0"
              >{command.shortcut || $t('keyboardShortcuts.browserUnassigned')}</kbd
            >
          </div>
        {/if}
      </div>
    {/if}
  {/each}
  <ButtonGroup tier="XS">
    <Btn variant="tonal" label={$t('common.refresh')} onclick={() => void reload()} />
    {#if chromium && !canUpdate}<Btn
        label={$t('keyboardShortcuts.browserSettings')}
        icon="openInNew"
        onclick={() => void openBrowserSettings()}
      />{/if}
  </ButtonGroup>
</SettingCard>
