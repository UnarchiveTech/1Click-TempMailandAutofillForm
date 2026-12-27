<script lang="ts">
import { onMount } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import { isLiveMailboxAddress } from '@/entrypoints/content/shared/address-liveness.js';
import type { AccountArchive } from '@/features/accounts/account-archive.js';
import {
  ACCOUNT_WORKSPACE_KEY,
  type AccountWorkspace,
  decryptAccountNote,
  type EmailChangeTask,
  finishEmailChange,
  loadAccountWorkspace,
  prepareEmailChange,
  safeAccountUrl,
  saveAccountNote,
} from '@/features/accounts/account-workspace.js';
import { auditLoginHealth } from '@/features/login-info/login-auditor.js';
import ConfirmDialog from '@/ui/blocks/dialogs/ConfirmDialog.svelte';
import RelatedMessagesDialog from '@/ui/blocks/dialogs/RelatedMessagesDialog.svelte';
import ButtonGroup from '@/ui/components/composites/ButtonGroup.svelte';
import CopyButton from '@/ui/components/composites/CopyButton.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import Badge from '@/ui/components/primitives/Badge.svelte';
import Btn from '@/ui/components/primitives/Btn.svelte';
import Checkbox from '@/ui/components/primitives/Checkbox.svelte';
import Dropdown from '@/ui/components/primitives/Dropdown.svelte';
import InputField from '@/ui/components/primitives/InputField.svelte';
import { localMessageText } from '@/utils/email/local-message-text.js';
import { logError } from '@/utils/logger.js';
import { isVaultLocked } from '@/utils/storage/vault-lock.js';
import { useCurrentTime } from '@/utils/time/time-store.js';
import type { Address, CredentialsHistoryItem } from '@/utils/types.js';
import { PORTAL_Z } from '@/utils/ui/portal-layers.js';
import { toastStore } from '@/utils/ui/toastStore.js';
import { hostMatchesDomainScope, normalizeDomain } from '@/utils/validation.js';

let {
  domain,
  logins,
  addresses,
  onClose,
  onOpenInbox,
  archiveOnly = false,
}: {
  domain: string;
  logins: CredentialsHistoryItem[];
  addresses: Address[];
  onClose: () => void;
  onOpenInbox: (email: string) => Promise<void>;
  archiveOnly?: boolean;
} = $props();
let workspace = $state<AccountWorkspace>({ version: 1, changes: [], workflows: [], notes: {} });
let locked = $state(true);
let loading = $state(true);
let busy = $state(false);
let failed = $state(false);
let note = $state('');
let originalNote = $state('');
let originalCipher = '';
let noteInitialized = false;
let loginId = $state('');
let targetId = $state('');
let attested = $state<Record<string, boolean>>({});
let confirmation = $state<{ message: string; onConfirm: () => void; destructive?: boolean } | null>(
  null
);
let related = $state<CredentialsHistoryItem | null>(null);
let password = $state('');
let passwordConfirm = $state('');
let archiveFile = $state<File | null>(null);
let openedArchive = $state<AccountArchive | null>(null);
let archiveLimit = $state(20);
let generation = 0;
let disposed = false;
const host = $derived(normalizeDomain(domain));
const siteLogins = $derived(logins.filter((login) => normalizeDomain(login.domain) === host));
const now = useCurrentTime();
const liveAddresses = $derived(addresses.filter((address) => isLiveMailboxAddress(address, $now)));
const changes = $derived(workspace.changes.filter((change) => change.domain === host));
const recovery = $derived(
  siteLogins.filter(
    (login) => login.signupStatus !== 'verified' || login.emailVerificationStatus === 'pending'
  )
);
const health = $derived(
  siteLogins.map((login) => ({
    login,
    report: auditLoginHealth(login, logins, addresses, $now),
    address: addresses.find(
      (address) =>
        address.id === login.addressId ||
        address.address.toLowerCase() === login.email?.toLowerCase()
    ),
  }))
);

async function load() {
  const request = ++generation;
  try {
    const [state, isLocked] = await Promise.all([loadAccountWorkspace(), isVaultLocked()]);
    if (disposed || request !== generation) return;
    workspace = state;
    locked = isLocked;
    failed = false;
    if (isLocked) {
      note = '';
      openedArchive = null;
      password = '';
      passwordConfirm = '';
      noteInitialized = false;
    } else if (
      !noteInitialized ||
      (note === originalNote && (state.notes[host] || '') !== originalCipher)
    ) {
      originalCipher = state.notes[host] || '';
      const plain = originalCipher ? await decryptAccountNote(originalCipher) : '';
      if (disposed || request !== generation) return;
      note = plain;
      originalNote = plain;
      noteInitialized = true;
    }
  } catch (error) {
    if (request === generation && !disposed) {
      failed = true;
      logError('Failed to load account workspace', error);
    }
  } finally {
    if (request === generation && !disposed) loading = false;
  }
}
onMount(() => {
  void load();
  const changed = (changes: Record<string, unknown>, area: string) => {
    if (
      area === 'session' ||
      changes[ACCOUNT_WORKSPACE_KEY] ||
      changes.vault_security_config ||
      changes.loginInfo
    )
      void load();
  };
  browser.storage.onChanged.addListener(changed);
  return () => {
    disposed = true;
    generation += 1;
    browser.storage.onChanged.removeListener(changed);
  };
});
function close() {
  if (busy) return;
  if (note !== originalNote) {
    confirmation = {
      message: $t('identities.discardChangesPrompt'),
      destructive: true,
      onConfirm: onClose,
    };
    return;
  }
  onClose();
}
async function perform(action: () => Promise<void>) {
  if (busy) return;
  busy = true;
  try {
    await action();
    await load();
  } catch (error) {
    logError('Account workspace action failed', error);
    toastStore.error($t('accountWorkspace.actionFailed'));
  } finally {
    busy = false;
  }
}
async function openSite(login?: CredentialsHistoryItem) {
  const url = safeAccountUrl(login?.website || host, host) || safeAccountUrl(host);
  if (!url) throw new Error('account-invalid-site');
  if (login?.id) {
    let attempts: unknown;
    try {
      attempts = (await browser.storage.session.get('signupAttempts_v1')).signupAttempts_v1;
    } catch {
      attempts = (await browser.storage.local.get('signupAttempts_v1')).signupAttempts_v1;
    }
    if (Array.isArray(attempts)) {
      const attempt = attempts.find(
        (value) =>
          value &&
          value.credentialId === login.id &&
          Number.isInteger(value.tabId) &&
          value.expiresAt > Date.now()
      );
      if (attempt) {
        try {
          const tab = await browser.tabs.get(attempt.tabId);
          if (tab.url && hostMatchesDomainScope(new URL(tab.url).hostname, host)) {
            await browser.tabs.update(attempt.tabId, { active: true });
            return;
          }
        } catch (error) {
          logError('Original signup tab is unavailable', error);
        }
      }
    }
  }
  await browser.tabs.create({ url });
}
async function saveNote() {
  await saveAccountNote(host, note, originalCipher);
  const state = await loadAccountWorkspace();
  originalCipher = state.notes[host] || '';
  originalNote = note;
  toastStore.success($t('common.saved'));
}
async function exportArchive() {
  if (password.length < 12 || password !== passwordConfirm)
    throw new Error('account-password-length');
  const { buildAccountArchive, sealAccountArchive } =
    await import('@/features/accounts/account-archive.js');
  const payload = await buildAccountArchive(host);
  const encrypted = await sealAccountArchive(payload, password);
  if (await isVaultLocked()) throw new Error('account-vault-locked');
  const { downloadJson } = await import('@/features/settings/backup-actions.js');
  downloadJson(encrypted, `1click-account-${host}-${new Date().toISOString().slice(0, 10)}.json`);
  password = '';
  passwordConfirm = '';
  toastStore.success($t('accountWorkspace.exportReady'));
}
async function readArchive() {
  if (!archiveFile || archiveFile.size > 60 * 1024 * 1024)
    throw new Error('account-archive-too-large');
  const { openAccountArchive } = await import('@/features/accounts/account-archive.js');
  const archive = await openAccountArchive(await archiveFile.text(), password);
  if (await isVaultLocked()) throw new Error('account-vault-locked');
  openedArchive = archive;
  archiveLimit = 20;
  password = '';
  passwordConfirm = '';
}
function finish(task: EmailChangeTask) {
  confirmation = {
    message: $t('accountWorkspace.confirmChange'),
    onConfirm: () => {
      void perform(() => finishEmailChange(task.id, true));
    },
  };
}
</script>

<ModalDialog
  open
  title={archiveOnly ? $t('accountWorkspace.openArchive') : domain}
  subtitle={archiveOnly ? undefined : $t('accountWorkspace.title')}
  maxWidth="xl"
  onClose={close}
>
  {#if loading}<p role="status">{$t('common.loading')}</p>
  {:else if failed}<p class="text-sm text-md-error" role="alert">{$t('toasts.operationFailed')}</p>
    <Btn label={$t('common.retry')} onclick={() => void load()} />
  {:else if locked}<p class="text-sm" role="status">{$t('savedLoginInfo.vaultLockedTitle')}</p>
  {:else}
    <div class="dialog-form" data-account-workspace>
      {#if !archiveOnly}
        <section class="dialog-section">
          <h3 class="ui-section-title">{$t('accountWorkspace.health')}</h3>
          {#each health as item, index (item.login.id || index)}
            <div class="space-y-1 rounded-xl bg-md-surface-container-low p-3">
              <p class="ui-row-primary break-all">{item.login.email || item.login.username}</p>
              {#each item.report.issues as issue (issue.kind)}<p class="ui-support text-md-warning">
                  {$t(issue.messageKey)}
                </p>{/each}
              {#if item.address?.accountStatus === 'archived'}<p class="ui-support text-md-warning">
                  {$t('common.archived')}
                </p>{/if}
              {#if item.address?.mailboxRefreshFailure}<p class="ui-support text-md-warning">
                  {$t('inbox.refreshHealth.title')}
                </p>{/if}
              {#if !item.address && item.login.addressId}<p class="ui-support text-md-warning">
                  {$t('accountWorkspace.missingInbox')}
                </p>{/if}
              {#if item.login.emailVerificationStatus === 'pending'}<Badge
                  variant="warning"
                  label={$t('savedLoginInfo.emailVerificationPending')}
                />{/if}
              {#if item.report.issues.length === 0 && !item.address?.mailboxRefreshFailure && item.address?.accountStatus !== 'archived' && item.login.emailVerificationStatus !== 'pending' && (!item.login.addressId || item.address)}<p
                  class="ui-support"
                >
                  {$t('accountWorkspace.noKnownIssues')}
                </p>{/if}
              <ButtonGroup tier="XS"
                ><Btn
                  variant="tonal"
                  label={$t('accountWorkspace.openSite')}
                  onclick={() => void perform(() => openSite(item.login))}
                />{#if item.address}<Btn
                    variant="tonal"
                    label={$t('savedLoginInfo.sitesOpenInbox')}
                    onclick={() => void perform(() => onOpenInbox(item.address!.address))}
                  />{/if}</ButtonGroup
              >
            </div>
          {/each}
        </section>
        <section class="dialog-section">
          <h3 class="ui-section-title">{$t('accountWorkspace.changeEmail')}</h3>
          <p class="ui-support">{$t('accountWorkspace.changeHint')}</p>
          <Dropdown
            zIndex={PORTAL_Z.dialogMenu}
            label={$t('nav.credentials')}
            ariaLabel={$t('nav.credentials')}
            bind:value={loginId}
            options={[
              { value: '', label: $t('accountWorkspace.select') },
              ...siteLogins
                .filter((login) => !!login.id)
                .map((login) => ({
                  value: login.id!,
                  label: login.email || login.username || login.id!,
                })),
            ]}
          />
          <Dropdown
            zIndex={PORTAL_Z.dialogMenu}
            label={$t('accountWorkspace.replacement')}
            ariaLabel={$t('accountWorkspace.replacement')}
            bind:value={targetId}
            options={[
              { value: '', label: $t('accountWorkspace.select') },
              ...liveAddresses.map((address) => ({ value: address.id, label: address.address })),
            ]}
          />
          <Btn
            label={$t('accountWorkspace.prepareChange')}
            disabled={busy || !loginId || !targetId}
            onclick={() => void perform(() => prepareEmailChange(loginId, targetId))}
          />
          {#each changes as task (task.id)}<div
              class="rounded-xl border border-md-outline-variant/40 p-3 space-y-2"
            >
              <p class="text-sm break-all">{task.fromEmail} → {task.toEmail}</p>
              {#if task.status === 'prepared'}<CopyButton
                  text={task.toEmail}
                  tooltip={$t('savedLoginInfo.copyEmail')}
                /><ButtonGroup tier="XS"
                  ><Btn
                    variant="tonal"
                    label={$t('accountWorkspace.openSite')}
                    onclick={() =>
                      void perform(() =>
                        openSite(siteLogins.find((login) => login.id === task.loginId))
                      )}
                  /><Btn
                    variant="tonal"
                    label={$t('savedLoginInfo.sitesOpenInbox')}
                    onclick={() => void perform(() => onOpenInbox(task.toEmail))}
                  /></ButtonGroup
                >
                <label class="flex items-start gap-2 text-sm"
                  ><Checkbox
                    checked={!!attested[task.id]}
                    onchange={(event) => {
                      attested = { ...attested, [task.id]: event.currentTarget.checked };
                    }}
                  />{$t('accountWorkspace.attestChange')}</label
                >
                <ButtonGroup
                  ><Btn
                    variant="ghost"
                    label={$t('common.cancel')}
                    disabled={busy}
                    onclick={() => void perform(() => finishEmailChange(task.id, false))}
                  /><Btn
                    label={$t('common.confirm')}
                    disabled={busy || !attested[task.id]}
                    onclick={() => finish(task)}
                  /></ButtonGroup
                >
              {:else}<Badge
                  variant={task.status === 'confirmed' ? 'success' : 'neutral'}
                  label={task.status === 'confirmed' ? $t('common.done') : $t('common.cancel')}
                />{/if}
            </div>{/each}
        </section>
        <section class="dialog-section">
          <h3 class="ui-section-title">{$t('accountWorkspace.recovery')}</h3>
          <p class="ui-support">{$t('accountWorkspace.recoveryHint')}</p>
          {#each recovery as login, index (login.id || index)}<div
              class="space-y-2 p-3 rounded-xl bg-md-surface-container-low"
            >
              <p class="text-sm break-all">{login.email || login.username}</p>
              <Badge
                variant="warning"
                label={login.signupStatus === 'failed'
                  ? $t('savedLoginInfo.signupFailed')
                  : login.signupStatus === 'submitted'
                    ? $t('savedLoginInfo.signupSubmitted')
                    : login.signupStatus === 'verified'
                      ? $t('savedLoginInfo.emailVerificationPending')
                      : $t('savedLoginInfo.signupUndetected')}
              /><ButtonGroup tier="XS"
                ><Btn
                  variant="tonal"
                  label={$t('accountWorkspace.resume')}
                  onclick={() => void perform(() => openSite(login))}
                /><Btn
                  variant="tonal"
                  label={$t('relatedMessages.title')}
                  onclick={() => {
                    related = login;
                  }}
                /></ButtonGroup
              >
            </div>{/each}
        </section>
        <section class="dialog-section">
          <h3 class="ui-section-title">{$t('accountWorkspace.notes')}</h3>
          <label class="sr-only" for="account-note">{$t('accountWorkspace.notes')}</label><textarea
            id="account-note"
            bind:value={note}
            maxlength="2000"
            rows="3"
            class="w-full text-sm p-3 rounded-xl bg-md-surface-container-low border border-md-outline-variant"
            disabled={busy}></textarea><Btn
            variant="tonal"
            label={$t('common.save')}
            disabled={busy || note === originalNote}
            onclick={() => void perform(saveNote)}
          />
        </section>
      {/if}
      <section class="dialog-section">
        {#if !archiveOnly}<h3 class="ui-section-title">{$t('accountWorkspace.archive')}</h3>{/if}
        <p class="ui-support">{$t('accountWorkspace.archiveHint')}</p>
        <InputField
          disabled={busy}
          variant="outlined"
          type="password"
          showToggle
          label={$t('accountWorkspace.password')}
          bind:value={password}
          autocomplete={archiveOnly ? 'current-password' : 'new-password'}
        />
        {#if !archiveOnly}<InputField
            disabled={busy}
            variant="outlined"
            type="password"
            label={$t('accountWorkspace.confirmPassword')}
            bind:value={passwordConfirm}
            autocomplete="new-password"
          /><Btn
            icon="download"
            label={$t('accountWorkspace.archive')}
            disabled={busy || password.length < 12 || password !== passwordConfirm}
            onclick={() => void perform(exportArchive)}
          />{/if}
        <label class="ui-field-label" for="account-archive-file"
          >{$t('accountWorkspace.chooseArchive')}</label
        ><input
          disabled={busy}
          id="account-archive-file"
          type="file"
          accept="application/json,.json"
          class="text-sm max-w-full"
          onchange={(event) => {
            archiveFile = event.currentTarget.files?.[0] || null;
            openedArchive = null;
          }}
        /><Btn
          variant="tonal"
          label={$t('accountWorkspace.openArchive')}
          disabled={busy || !archiveFile || !password}
          onclick={() => void perform(readArchive)}
        />
        {#if openedArchive}
          <div class="space-y-2" data-account-archive-index>
            <h4 class="ui-section-title">{openedArchive.domain}</h4>
            <p class="ui-support">{openedArchive.exportedAt}</p>
            <p class="text-sm">
              {$t('nav.credentials')}: {openedArchive.logins.length} · {$t('nav.profiles')}: {openedArchive
                .identities.length} · {$t('nav.mailbox')}: {openedArchive.messages.length} · {$t(
                'inbox.attachments'
              )}: {openedArchive.index.attachmentCount}
            </p>
            <p class="text-sm whitespace-pre-wrap">{openedArchive.note}</p>
            {#each openedArchive.logins.slice(0, archiveLimit) as login, index (login.id || index)}
              <div class="space-y-1">
                <p class="text-sm break-all">{login.email} {login.username}</p>
                {#if login.password}<CopyButton
                    text={login.password}
                    sensitive
                    label={$t('savedLoginInfo.copyPassword')}
                  />{/if}
              </div>
            {/each}
            {#each openedArchive.identities.slice(0, archiveLimit) as identity, index (identity.id || index)}
              <details>
                <summary class="text-sm cursor-pointer">{identity.name}</summary>
                <p class="text-sm">{identity.firstNames} {identity.lastNames}</p>
                <p class="text-sm break-all">{identity.preferredEmail} {identity.phone}</p>
              </details>
            {/each}
            {#each openedArchive.messages.slice(0, archiveLimit) as message, index (message.id + index)}
              <details>
                <summary class="text-sm cursor-pointer">{message.subject}</summary>
                <pre class="text-sm whitespace-pre-wrap break-words">{localMessageText(
                    message
                  )}</pre>
                {#each message.attachments || [] as attachment, attachmentIndex (attachmentIndex)}<p
                    class="ui-support break-all"
                  >
                    {attachment.filename} · {attachment.mimeType}
                  </p>{/each}
              </details>
            {/each}
            {#if Math.max(openedArchive.logins.length, openedArchive.identities.length, openedArchive.messages.length) > archiveLimit}<Btn
                variant="ghost"
                label={$t('accountWorkspace.more')}
                onclick={() => {
                  archiveLimit += 20;
                }}
              />{/if}
          </div>
        {/if}
      </section>
    </div>
  {/if}
</ModalDialog>
<ConfirmDialog
  confirmDialog={confirmation}
  onClose={() => {
    confirmation = null;
  }}
/>
{#if related}<RelatedMessagesDialog
    login={related}
    onClose={() => {
      related = null;
    }}
  />{/if}
