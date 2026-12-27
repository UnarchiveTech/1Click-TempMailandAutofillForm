<script lang="ts">
/**
 * Declarative Floating Action component.
 *
 * Mount this component inside any page or view to dynamically register its
 * primary Floating Action Button (FAB) and Sidebar CTA without hardcoded switch-cases.
 */

import { getContext } from 'svelte';
import { t } from 'svelte-i18n';
import type { KnownIconName } from '@/ui/components/icons/icon-names.js';
import Btn from '@/ui/components/primitives/Btn.svelte';
import { fabLabelKeyForKind, type SidebarFabKind } from '@/utils/ui/sidebar-fab.js';
import {
  clearActiveFabAction,
  type FloatingActionDescriptor,
  setActiveFabAction,
} from './fab-action-store.js';
import { MANAGEMENT_DIALOG } from './management-dialog-context.js';

let {
  kind = 'createAddress' as SidebarFabKind,
  icon = undefined as KnownIconName | undefined,
  labelKey = undefined as string | undefined,
  label = undefined as string | undefined,
  onclick = () => {},
}: {
  kind?: SidebarFabKind;
  icon?: KnownIconName;
  labelKey?: string;
  label?: string;
  onclick?: () => void;
} = $props();
const workspaceVisible = getContext<(() => boolean) | undefined>('workspace-visible');
const manager = getContext(MANAGEMENT_DIALOG);

$effect(() => {
  if (manager || (workspaceVisible && !workspaceVisible())) return;
  const action: FloatingActionDescriptor = {
    kind,
    icon,
    labelKey,
    label,
    onclick,
  };
  setActiveFabAction(action);
  return () => clearActiveFabAction(action);
});
</script>

{#if manager}
  <Btn
    variant="tonal"
    icon={icon ?? 'add'}
    label={label ?? $t(labelKey ?? fabLabelKeyForKind(kind))}
    {onclick}
  />
{/if}
