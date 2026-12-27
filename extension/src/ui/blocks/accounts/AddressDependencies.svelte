<script lang="ts">
import { onMount } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import {
  type AddressDependencies,
  addressDependencies,
  loadAccountWorkspace,
} from '@/features/accounts/account-workspace.js';
import type { MailboxRule } from '@/features/address/mailbox-rules.js';
import type { SiteRule } from '@/features/intelligence/site-rules.js';
import type { SiteProfile } from '@/features/intelligence/types.js';
import Btn from '@/ui/components/primitives/Btn.svelte';
import { isEmailStarred } from '@/utils/email/email-star-key.js';
import { logError } from '@/utils/logger.js';
import { getEmailMaps } from '@/utils/storage/storage-keys.js';
import { arrayOrEmpty, isObjectRecord } from '@/utils/storage/storage-shape-guards.js';
import type { Address, CredentialsHistoryItem, Email, Identity } from '@/utils/types.js';

let {
  addressIds,
  onReady = (_ready: boolean) => {},
}: { addressIds: string[]; onReady?: (ready: boolean) => void } = $props();
let loading = $state(true);
let failed = $state(false);
let entries = $state<
  Array<{
    address: Address;
    dependencies: AddressDependencies;
    messages: number;
    starred: number;
    attachments: number;
  }>
>([]);
let limit = $state(20);
let generation = 0;
let disposed = false;
async function load() {
  const current = ++generation;
  loading = true;
  failed = false;
  onReady(false);
  try {
    const [raw, workspace, maps] = await Promise.all([
      browser.storage.local.get([
        'addresses',
        'archivedAddressOverflow',
        'loginInfo',
        'identities',
        'siteProfiles',
        'mailboxRules',
        'siteRules',
        'starredEmails',
      ]),
      loadAccountWorkspace(),
      getEmailMaps(),
    ]);
    const data = {
      logins: arrayOrEmpty<CredentialsHistoryItem>(raw.loginInfo),
      identities: arrayOrEmpty<Identity>(raw.identities),
      profiles: (isObjectRecord(raw.siteProfiles) ? raw.siteProfiles : {}) as Record<
        string,
        SiteProfile
      >,
      mailboxRules: arrayOrEmpty<MailboxRule>(raw.mailboxRules),
      siteRules: arrayOrEmpty<SiteRule>(raw.siteRules),
      changes: workspace.changes,
    };
    const stars = new Set(arrayOrEmpty<string>(raw.starredEmails));
    const next = [
      ...arrayOrEmpty<Address>(raw.addresses),
      ...arrayOrEmpty<Address>(raw.archivedAddressOverflow),
    ]
      .filter(
        (address) =>
          address && typeof address.address === 'string' && addressIds.includes(address.id)
      )
      .filter((address, index, all) => all.findIndex((entry) => entry.id === address.id) === index)
      .map((address) => {
        const messages = new Map<string, Email>();
        for (const bags of [maps.archivedEmails, maps.storedEmails])
          for (const [inbox, bag] of Object.entries(bags))
            if (inbox.toLowerCase() === address.address.toLowerCase())
              for (const message of bag)
                if (!message.local_deleted) messages.set(message.id, message);
        return {
          address,
          dependencies: addressDependencies(address, data),
          messages: messages.size,
          starred: [...messages.values()].filter((message) =>
            isEmailStarred(stars, message.id, address.address)
          ).length,
          attachments: [...messages.values()].reduce(
            (total, message) => total + (message.attachments?.length || 0),
            0
          ),
        };
      });
    if (disposed || current !== generation) return;
    entries = next;
    onReady(true);
  } catch (error) {
    if (disposed || current !== generation) return;
    logError('Failed to inspect inbox dependencies', error);
    failed = true;
  } finally {
    if (!disposed && current === generation) loading = false;
  }
}
onMount(() => {
  void load();
  const changed = (changes: Record<string, unknown>, area: string) => {
    if (
      area === 'local' &&
      Object.keys(changes).some(
        (key) =>
          [
            'addresses',
            'loginInfo',
            'identities',
            'siteProfiles',
            'mailboxRules',
            'siteRules',
            'starredEmails',
            'accountWorkspace_v1',
            'storedEmails',
            'archivedEmails',
          ].includes(key) ||
          key.startsWith('storedEmailsByAddress_') ||
          key.startsWith('archivedEmailsByAddress_')
      )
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
</script>

<section class="space-y-3" data-address-dependencies aria-busy={loading}>
  <h3 class="ui-section-title">{$t('accountWorkspace.dependencies')}</h3>
  {#if loading}<p class="ui-support" role="status">{$t('common.loading')}</p>
  {:else if failed}<p class="text-sm text-md-error" role="alert">{$t('toasts.operationFailed')}</p>
    <Btn variant="tonal" label={$t('common.retry')} onclick={() => void load()} />
  {:else}
    {#each entries as entry (entry.address.id)}
      <div class="space-y-2 border-b border-md-outline-variant/30 pb-3">
        <p class="ui-row-primary break-all">{entry.address.address}</p>
        <dl class="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <dt>{$t('nav.credentials')}</dt>
          <dd>{entry.dependencies.logins.length}</dd>
          <dt>{$t('accountWorkspace.recovery')}</dt>
          <dd>{entry.dependencies.pending.length}</dd>
          <dt>{$t('nav.profiles')}</dt>
          <dd>{entry.dependencies.identities.length}</dd>
          <dt>{$t('accountWorkspace.rules')}</dt>
          <dd>{entry.dependencies.siteRules.length + entry.dependencies.mailboxRules.length}</dd>
          <dt>{$t('nav.mailbox')}</dt>
          <dd>{entry.messages}</dd>
          <dt>{$t('inbox.emailActions.star')}</dt>
          <dd>{entry.starred}</dd>
          <dt>{$t('inbox.attachments')}</dt>
          <dd>{entry.attachments}</dd>
        </dl>
        {#each entry.dependencies.logins.slice(0, limit) as login, index (login.id || index)}<p
            class="ui-support break-all"
          >
            {login.domain} · {login.email}
          </p>{/each}
        {#each entry.dependencies.sites.slice(0, limit) as domain (domain)}<p
            class="ui-support break-all"
          >
            {domain}
          </p>{/each}
        {#each entry.dependencies.identities.slice(0, limit) as identity (identity.id)}<p
            class="ui-support"
          >
            {identity.name}
          </p>{/each}
        {#each [...entry.dependencies.mailboxRules, ...entry.dependencies.siteRules].slice(0, limit) as rule, index (rule.id + index)}<p
            class="ui-support"
          >
            {rule.name || rule.id}
          </p>{/each}
        {#each entry.dependencies.changes as change (change.id)}<p class="ui-support break-all">
            {change.fromEmail} → {change.toEmail}
          </p>{/each}
        {#if Math.max(entry.dependencies.logins.length, entry.dependencies.sites.length, entry.dependencies.identities.length, entry.dependencies.mailboxRules.length + entry.dependencies.siteRules.length) > limit}<Btn
            variant="ghost"
            label={$t('accountWorkspace.more')}
            onclick={() => {
              limit += 20;
            }}
          />{/if}
      </div>
    {/each}
    <p class="ui-support text-md-on-surface-variant">{$t('accountWorkspace.dependenciesHint')}</p>
  {/if}
</section>
