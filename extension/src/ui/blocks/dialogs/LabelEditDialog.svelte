<script lang="ts">
import { getContext, onMount } from 'svelte';
import { t } from 'svelte-i18n';
import LabelIconPicker from '@/ui/components/composites/LabelIconPicker.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import {
  MANAGEMENT_DIALOG,
  type ManagementDialogContext,
} from '@/ui/components/composites/management-dialog-context.js';
import type { KnownIconName } from '@/ui/components/icons/icon-names.js';
import { Btn, Checkbox, InputField } from '@/ui/components/primitives';
import {
  editEmailLabel,
  getEmailLabelCatalog,
  labelColorFor,
  labelIconFor,
} from '@/utils/email/email-label-catalog.js';
import { normalizeLabelExclusions } from '@/utils/email/label-groups.js';
import { logError } from '@/utils/logger.js';
import { responsiveButtonLayout } from '@/utils/ui/responsive-button-layout.js';
import { toastStore } from '@/utils/ui/toastStore.js';

let {
  name,
  onClose,
  onSaved = () => {},
}: { name: string; onClose: () => void; onSaved?: () => void } = $props();
const manager = getContext<ManagementDialogContext | undefined>(MANAGEMENT_DIALOG);
let original = '';
let value = $state('');
let color = $state('#6750a4');
let senderColor = $state(false);
let icon = $state<KnownIconName>('label');
let ready = $state(false);
let expiryDays = $state<number | undefined>(undefined);
let group = $state('');
let exclusive = $state(false);
let description = $state('');
let exclusions = $state('');
let busy = $state(false);
const draft = $derived(
  JSON.stringify([
    value,
    color,
    senderColor,
    icon,
    expiryDays,
    group,
    exclusive,
    description,
    exclusions,
  ])
);
onMount(() => {
  let disposed = false;
  value = name;
  void getEmailLabelCatalog()
    .then((catalog) => {
      if (disposed) return;
      const definition = catalog.find((label) => label.name === name);
      color = definition?.color ?? labelColorFor(catalog, name);
      senderColor = !definition || definition.colorMode === 'sender';
      icon = labelIconFor(catalog, name);
      expiryDays = definition?.expiresAfterDays;
      group = definition?.group ?? '';
      exclusive = definition?.exclusive ?? false;
      description = definition?.description ?? '';
      exclusions = definition?.mutuallyExclusiveWith?.join(', ') ?? '';
      original = draft;
      ready = true;
    })
    .catch((error) => {
      logError('Failed to load label', error);
      toastStore.error($t('toasts.operationFailed'));
    });
  return () => {
    disposed = true;
  };
});
async function save() {
  const trimmed = value.trim();
  if (
    !trimmed ||
    !ready ||
    busy ||
    (expiryDays !== undefined &&
      (!Number.isInteger(expiryDays) || expiryDays < 1 || expiryDays > 365))
  )
    return;
  busy = true;
  try {
    if (
      !(await editEmailLabel(name, {
        name: trimmed,
        color,
        colorMode: senderColor ? 'sender' : undefined,
        icon,
        expiresAfterDays: expiryDays,
        group: group.trim() || undefined,
        exclusive: group.trim() && exclusive ? true : undefined,
        description: description.trim() || undefined,
        mutuallyExclusiveWith: normalizeLabelExclusions(exclusions.split(','), trimmed),
      }))
    ) {
      toastStore.error($t('labelManagement.duplicateName'));
      return;
    }
    onSaved();
    onClose();
  } catch (error) {
    logError('Failed to rename label', error);
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    busy = false;
  }
}
</script>

<ModalDialog
  open
  managementStep
  dirty={() => ready && original !== draft}
  busy={() => busy}
  title={$t('labelManagement.rename')}
  onClose={() => {
    if (!busy) onClose();
  }}
  maxWidth="sm"
>
  <fieldset disabled={!ready || busy}>
    <LabelIconPicker bind:value={icon} name={value} />
    <div class="flex items-center gap-2">
      <input
        type="color"
        class="w-8 h-8 rounded-lg cursor-pointer border-0 p-0.5 bg-transparent shrink-0"
        bind:value={color}
        oninput={() => {
          senderColor = false;
        }}
        aria-label={$t('labelManagement.labelColor')}
      />
      <input
        class="flex-1 bg-md-secondary-container rounded-lg px-3 py-2 text-sm text-md-on-secondary-container outline-none border border-md-primary min-w-0"
        bind:value
        aria-label={$t('labelManagement.rename')}
        onkeydown={(event) => {
          if (event.key === 'Enter') void save();
        }}
      />
    </div>
    <label class="flex items-center gap-2 ui-label"
      ><Checkbox bind:checked={senderColor} />{$t('labelManagement.senderColor')}</label
    >
    <InputField
      type="number"
      min="1"
      max="365"
      label={$t('labelManagement.expiryDays')}
      bind:value={expiryDays}
    />
    <InputField label={$t('labelManagement.group')} bind:value={group} maxlength={64} />
    {#if group.trim()}<label class="flex items-center gap-2 ui-label"
        ><Checkbox bind:checked={exclusive} />{$t('labelManagement.exclusiveGroup')}</label
      >{/if}
    <InputField
      label={$t('labelManagement.description')}
      bind:value={description}
      maxlength={240}
    />
    <InputField
      label={$t('labelManagement.excludedLabels')}
      bind:value={exclusions}
      maxlength={2080}
    />
  </fieldset>
  {#snippet footer()}
    <div class="flex flex-nowrap gap-3 w-full" use:responsiveButtonLayout data-action-tier="S">
      <Btn
        variant="ghost"
        class="flex-1"
        disabled={busy}
        onclick={() => (manager ? manager.back() : onClose())}>{$t('common.cancel')}</Btn
      >
      <Btn
        variant="primary"
        class="flex-1"
        disabled={!ready || busy || !value.trim()}
        onclick={() => void save()}>{$t('common.save')}</Btn
      >
    </div>
  {/snippet}
</ModalDialog>
