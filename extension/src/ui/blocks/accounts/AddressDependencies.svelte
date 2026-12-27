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
import Icon from '@/ui/components/icons/Icon.svelte';
import type { KnownIconName } from '@/ui/components/icons/icon-names.js';
import Badge from '@/ui/components/primitives/Badge.svelte';
import Btn from '@/ui/components/primitives/Btn.svelte';
import { isEmailStarred } from '@/utils/email/email-star-key.js';
import { logError } from '@/utils/logger.js';
import { getEmailMaps } from '@/utils/storage/storage-keys.js';
import { arrayOrEmpty, isObjectRecord } from '@/utils/storage/storage-shape-guards.js';
import type { Address, CredentialsHistoryItem, Email, Identity } from '@/utils/types.js';

let {
  addressIds,
  onReady = (_ready: boolean) => {},
  /** Off where the surrounding dialog already carries the title. */
  heading = true,
}: { addressIds: string[]; onReady?: (ready: boolean) => void; heading?: boolean } = $props();

interface LinkedRow {
  title: string;
  detail?: string;
  pending?: boolean;
}

/** Only the kinds of record that exist, each under its own name. */
function linkedGroups(address: Address, dependencies: AddressDependencies) {
  const { logins, pending, sites, identities, mailboxRules, siteRules, changes } = dependencies;
  const host = (domain: string) => domain.toLowerCase().replace(/^www\./, '');
  const loginHosts = new Set(logins.map((login) => host(login.domain)));
  const groups: Array<{ label: string; icon: KnownIconName; rows: LinkedRow[] }> = [
    {
      label: 'nav.credentials',
      icon: 'key',
      rows: logins.map((login) => ({
        title: login.domain,
        detail:
          login.email?.toLowerCase() === address.address.toLowerCase()
            ? undefined
            : (login.email ?? undefined),
        pending: pending.includes(login),
      })),
    },
    {
      // A site with a saved login is already listed above.
      label: 'nav.sites',
      icon: 'globe',
      rows: sites.filter((site) => !loginHosts.has(host(site))).map((title) => ({ title })),
    },
    {
      label: 'nav.profiles',
      icon: 'person',
      rows: identities.map((identity) => ({ title: identity.name })),
    },
    {
      label: 'accountWorkspace.rules',
      icon: 'automation',
      rows: [...mailboxRules, ...siteRules].map((rule) => ({ title: rule.name || rule.id })),
    },
    {
      label: 'accountWorkspace.changeEmail',
      icon: 'mail',
      rows: changes.map((change) => ({ title: `${change.fromEmail} → ${change.toEmail}` })),
    },
  ];
  return groups.filter((group) => group.rows.length > 0);
}
let loading = $state(true);
let failed = $state(false);
// Raw: replaced whole, and `pending` must hold the same objects as `logins`.
let entries = $state.raw<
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
  {#if heading}<h3 class="ui-section-title">{$t('accountWorkspace.dependencies')}</h3>{/if}
  {#if loading}<p class="ui-support" role="status">{$t('common.loading')}</p>
  {:else if failed}<p class="text-sm text-md-error" role="alert">{$t('toasts.operationFailed')}</p>
    <Btn variant="tonal" label={$t('common.retry')} onclick={() => void load()} />
  {:else}
    {#each entries as entry (entry.address.id)}
      {@const groups = linkedGroups(entry.address, entry.dependencies)}
      <div class="space-y-2 border-b border-md-outline-variant/30 pb-3">
        <p class="ui-row-primary break-all">{entry.address.address}</p>
        <dl class="grid grid-cols-3 gap-2">
          {#each [['accountWorkspace.messages', entry.messages], ['automation.factStarred', entry.starred], ['inbox.attachments', entry.attachments]] as const as [label, count] (label)}
            <div
              class="flex flex-col-reverse items-center rounded-xl bg-md-surface-container px-1 py-2 text-center"
            >
              <dt class="ui-support text-md-on-surface-variant">{$t(label)}</dt>
              <dd class="text-lg font-semibold text-md-on-surface">{count}</dd>
            </div>
          {/each}
        </dl>
        {#each groups as group (group.label)}
          <div class="space-y-1">
            <h4 class="flex items-center gap-1.5 ui-label text-md-on-surface">
              <Icon name={group.icon} class="w-4 h-4 text-md-primary" />
              <span>{$t(group.label)}</span>
              <span class="text-md-on-surface-variant">{group.rows.length}</span>
            </h4>
            <ul
              class="divide-y divide-md-outline-variant/20 rounded-xl bg-md-surface-container px-3"
            >
              {#each group.rows.slice(0, limit) as row, index (index)}
                <li class="flex items-center gap-2 py-2">
                  <div class="min-w-0 flex-1">
                    <p class="text-sm text-md-on-surface break-all">{row.title}</p>
                    {#if row.detail}<p class="ui-support text-md-on-surface-variant break-all">
                        {row.detail}
                      </p>{/if}
                  </div>
                  {#if row.pending}<Badge
                      variant="outline"
                      label={$t('accountWorkspace.notConfirmed')}
                    />{/if}
                </li>
              {/each}
            </ul>
          </div>
        {:else}
          <p class="ui-support text-md-on-surface-variant">
            {$t('accountWorkspace.nothingLinked')}
          </p>
        {/each}
        {#if groups.some((group) => group.rows.length > limit)}<Btn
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
