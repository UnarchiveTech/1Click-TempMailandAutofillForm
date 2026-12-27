<script lang="ts">
import { type Snippet, setContext, tick } from 'svelte';
import { t } from 'svelte-i18n';
import Btn from '@/ui/components/primitives/Btn.svelte';
import ModalDialog from './ModalDialog.svelte';
import {
  MANAGEMENT_DIALOG,
  type ManagementDialogContext,
  type ManagementStep,
} from './management-dialog-context.js';

let {
  title,
  children,
  onClose,
  directEditor = false,
}: {
  title: string;
  children: Snippet;
  onClose: () => void;
  directEditor?: boolean;
} = $props();

let step = $state.raw<ManagementStep | null>(null);
let discard = $state<'back' | 'close' | null>(null);
let stepHeading: HTMLElement | undefined = $state();
let keepButton: HTMLElement | undefined = $state();
let surface = $state<HTMLElement | null>(null);
let listing = $state<HTMLElement | null>(null);
const discardId = $props.id();

function leave(action: 'back' | 'close', confirmed = false) {
  if (step?.busy()) return;
  if (!confirmed && step?.dirty()) {
    discard = action;
    void tick().then(() => keepButton?.querySelector('button')?.focus());
    return;
  }
  discard = null;
  if (action === 'close' || !step) onClose();
  else step.close();
}

function keepEditing() {
  discard = null;
  void tick().then(() => stepHeading?.focus());
}

setContext<ManagementDialogContext>(MANAGEMENT_DIALOG, {
  register(next) {
    const opener = document.activeElement;
    const scrollPositions = Array.from(
      listing?.querySelectorAll<HTMLElement>('.scroll-body') ?? []
    ).map((element) => ({ element, top: element.scrollTop }));
    step = next;
    void tick().then(() => {
      if (step === next) stepHeading?.focus();
    });
    return () => {
      if (step !== next) return;
      step = null;
      discard = null;
      void tick().then(() => {
        if (!surface?.isConnected || step) return;
        if (directEditor) {
          onClose();
          return;
        }
        for (const { element, top } of scrollPositions) element.scrollTop = top;
        if (opener instanceof HTMLElement && surface.contains(opener)) {
          opener.focus({ preventScroll: true });
        } else {
          (
            listing?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? surface
          ).focus({ preventScroll: true });
        }
      });
    };
  },
  back: () => leave('back'),
});
</script>

<ModalDialog
  open
  {title}
  management
  showCloseButton={false}
  bodyScroll={false}
  bind:dialogRef={surface}
  onClose={() => {
    if (discard) keepEditing();
    else leave(step ? 'back' : 'close');
  }}
>
  {#snippet headerActions()}
    <Btn variant="ghost" disabled={!!discard || step?.busy()} onclick={() => leave('close')}
      >{$t('common.close')}</Btn
    >
  {/snippet}
  <div
    bind:this={listing}
    class="min-h-0 flex-1 flex-col"
    class:flex={!step}
    hidden={!!step}
    inert={!!step}
  >
    {@render children()}
  </div>
  {#if step}
    <div class="shrink-0 pb-2">
      {#if !directEditor}
        <Btn variant="ghost" disabled={!!discard || step.busy()} onclick={() => leave('back')}
          >{$t('common.back')}</Btn
        >
      {/if}
      <h3 bind:this={stepHeading} tabindex="-1" class="dialog-heading">{step.title()}</h3>
      {#if step.subtitle()}
        <p class="dialog-description">{step.subtitle()}</p>
      {/if}
    </div>
    <div class="scroll-body scroll-body-framed min-h-0 flex-1 overflow-y-auto" inert={!!discard}>
      {@render step.content()?.()}
    </div>
  {/if}
  {#snippet footer()}
    {#if discard && step}
      <div class="w-full space-y-2">
        <p id={discardId} class="dialog-description">{$t('identities.discardChangesPrompt')}</p>
        <div class="flex flex-wrap justify-end gap-2">
          <Btn
            variant="dangerOutline"
            aria-describedby={discardId}
            onclick={() => leave(discard ?? 'back', true)}>{$t('identities.discardChanges')}</Btn
          >
          <span bind:this={keepButton}
            ><Btn variant="tonal" aria-describedby={discardId} onclick={keepEditing}
              >{$t('identities.keepEditing')}</Btn
            ></span
          >
        </div>
      </div>
    {:else if step}
      {#if !step.footer()}
        <Btn variant="ghost" disabled={step.busy()} onclick={() => leave('back')}
          >{$t('common.cancel')}</Btn
        >
      {/if}
      {@render step.footer()?.()}
    {/if}
  {/snippet}
</ModalDialog>
