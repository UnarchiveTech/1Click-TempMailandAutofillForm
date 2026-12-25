import { browser } from 'wxt/browser';
import { isLiveMailboxAddress } from '@/entrypoints/content/shared/address-liveness.js';
import type { MailboxRule } from '@/features/address/mailbox-rules.js';
import type { WorkspaceChangeStatus } from '@/features/automation/fields.js';
import type { SiteRule } from '@/features/intelligence/site-rules.js';
import type { SiteProfile } from '@/features/intelligence/types.js';
import { LOCKS, withAddressLock, withLock } from '@/utils/mutex.js';
import { arrayOrEmpty, isObjectRecord } from '@/utils/storage/storage-shape-guards.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { UNDO_GENERATION_KEY } from '@/utils/storage/undo-generation.js';
import type { Address, CredentialsHistoryItem, Identity } from '@/utils/types.js';
import { hostMatchesDomainScope, normalizeDomain } from '@/utils/validation.js';

export const ACCOUNT_WORKSPACE_KEY = 'accountWorkspace_v1';
export const ACCOUNT_WORKSPACE_LIMITS = { changes: 100, workflows: 25, notes: 100 } as const;
export type WorkflowStep =
  | 'open_site'
  | 'select_identity'
  | 'prepare_inbox'
  | 'review_autofill'
  | 'confirm_change';
export const WORKFLOW_STEPS: readonly WorkflowStep[] = [
  'open_site',
  'select_identity',
  'prepare_inbox',
  'review_autofill',
  'confirm_change',
];
export interface AccountWorkflow {
  id: string;
  name: string;
  domain: string;
  identityId: string;
  provider: string;
  steps: WorkflowStep[];
  updatedAt: number;
}
export interface EmailChangeTask {
  id: string;
  loginId: string;
  domain: string;
  fromEmail: string;
  toEmail: string;
  toAddressId: string;
  status: WorkspaceChangeStatus;
  updatedAt: number;
}
export interface AccountWorkspace {
  version: 1;
  changes: EmailChangeTask[];
  workflows: AccountWorkflow[];
  /** Device-encrypted, per-domain notes. */
  notes: Record<string, string>;
}
const normalizedEmail = (value: unknown) =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';
const boundedText = (value: unknown, max: number) =>
  typeof value === 'string' && value.length <= max ? value : '';

async function requireUnlocked(): Promise<void> {
  const { isVaultLocked } = await import('@/utils/storage/vault-lock.js');
  if (await isVaultLocked()) throw new Error('account-vault-locked');
}

export function safeAccountUrl(value: string, domain?: string): string | null {
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hostname.includes('*') ||
      !url.hostname.includes('.')
    )
      return null;
    if (domain && !hostMatchesDomainScope(url.hostname, domain)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function normalizeWorkspace(raw: unknown): AccountWorkspace {
  const value = isObjectRecord(raw) ? raw : {};
  const changes = arrayOrEmpty<EmailChangeTask>(value.changes)
    .filter(
      (item) =>
        isObjectRecord(item) &&
        typeof item.id === 'string' &&
        item.id.length <= 128 &&
        typeof item.loginId === 'string' &&
        item.loginId.length <= 128 &&
        typeof item.domain === 'string' &&
        !!safeAccountUrl(item.domain) &&
        typeof item.fromEmail === 'string' &&
        item.fromEmail.length <= 254 &&
        typeof item.toEmail === 'string' &&
        item.toEmail.length <= 254 &&
        typeof item.toAddressId === 'string' &&
        item.toAddressId.length <= 128 &&
        ['prepared', 'confirmed', 'cancelled'].includes(item.status) &&
        Number.isFinite(item.updatedAt)
    )
    .map((item) => ({
      id: item.id,
      loginId: item.loginId,
      domain: normalizeDomain(item.domain),
      fromEmail: item.fromEmail,
      toEmail: item.toEmail,
      toAddressId: item.toAddressId,
      status: item.status,
      updatedAt: item.updatedAt,
    }))
    .filter((item, index, all) => all.findIndex((entry) => entry.id === item.id) === index)
    .slice(-ACCOUNT_WORKSPACE_LIMITS.changes);
  const workflows = arrayOrEmpty<AccountWorkflow>(value.workflows)
    .filter(
      (item) =>
        isObjectRecord(item) &&
        !!boundedText(item.id, 128) &&
        !!boundedText(item.name, 80) &&
        typeof item.domain === 'string' &&
        !!safeAccountUrl(item.domain) &&
        typeof item.identityId === 'string' &&
        item.identityId.length <= 128 &&
        typeof item.provider === 'string' &&
        item.provider.length <= 128 &&
        Array.isArray(item.steps) &&
        item.steps.length > 0 &&
        item.steps.length <= 4 &&
        new Set(item.steps).size === item.steps.length &&
        item.steps.every((step) => WORKFLOW_STEPS.includes(step)) &&
        (!item.steps.includes('review_autofill') || item.steps.includes('open_site')) &&
        (!item.steps.includes('select_identity') || !!item.identityId) &&
        Number.isFinite(item.updatedAt)
    )
    .map((item) => ({
      id: item.id,
      name: item.name,
      domain: item.domain,
      identityId: item.identityId,
      provider: item.provider,
      steps: WORKFLOW_STEPS.filter((step) => item.steps.includes(step)),
      updatedAt: item.updatedAt,
    }))
    .filter((item, index, all) => all.findIndex((entry) => entry.id === item.id) === index)
    .slice(0, ACCOUNT_WORKSPACE_LIMITS.workflows);
  const notes: Record<string, string> = Object.fromEntries(
    Object.entries(isObjectRecord(value.notes) ? value.notes : {})
      .flatMap(([domain, note]) =>
        safeAccountUrl(domain) &&
        typeof note === 'string' &&
        note.startsWith('_enc_:') &&
        note.length <= 16000
          ? [[domain, note] as const]
          : []
      )
      .slice(0, ACCOUNT_WORKSPACE_LIMITS.notes)
  );
  return { version: 1, changes, workflows, notes };
}

export async function loadAccountWorkspace(): Promise<AccountWorkspace> {
  const result = await browser.storage.local.get(ACCOUNT_WORKSPACE_KEY);
  return normalizeWorkspace(result[ACCOUNT_WORKSPACE_KEY]);
}

/** Import merges never silently evict an existing workflow or pending change. */
export function mergeAccountWorkspaces(
  currentValue: unknown,
  incomingValue: unknown
): AccountWorkspace {
  const current = normalizeWorkspace(currentValue);
  const incoming = normalizeWorkspace(incomingValue);
  const changes = [
    ...new Map([...current.changes, ...incoming.changes].map((item) => [item.id, item])).values(),
  ];
  const workflows = [
    ...new Map(
      [...current.workflows, ...incoming.workflows].map((item) => [item.id, item])
    ).values(),
  ];
  const notes = { ...current.notes, ...incoming.notes };
  if (
    changes.length > ACCOUNT_WORKSPACE_LIMITS.changes ||
    workflows.length > ACCOUNT_WORKSPACE_LIMITS.workflows ||
    Object.keys(notes).length > ACCOUNT_WORKSPACE_LIMITS.notes
  )
    throw new Error('account-limit');
  return { version: 1, changes, workflows, notes };
}

async function mutateWorkspace<T>(
  update: (state: AccountWorkspace) => T | Promise<T>,
  persist?: (state: AccountWorkspace, result: T) => Promise<void>
): Promise<void> {
  await withLock('vault_rekey_lock', () =>
    withLock('account_workspace_lock', async () => {
      const state = await loadAccountWorkspace();
      const result = await update(state);
      if (persist) await persist(state, result);
      else await writeWithRetry({ [ACCOUNT_WORKSPACE_KEY]: state });
    })
  );
}

export async function decryptAccountNote(value: string): Promise<string> {
  if (!value.startsWith('_enc_:')) throw new Error('account-invalid-note');
  const { decrypt } = await import('@/utils/security/crypto.js');
  return decrypt(value.slice(6));
}

export async function saveAccountNote(
  domain: string,
  note: string,
  expectedCipher?: string
): Promise<void> {
  const host = normalizeDomain(domain);
  if (!safeAccountUrl(host) || note.length > 2000) throw new Error('account-invalid-note');
  await mutateWorkspace(async (state) => {
    await requireUnlocked();
    const { encrypt } = await import('@/utils/security/crypto.js');
    const encrypted = note ? `_enc_:${await encrypt(note)}` : '';
    if (expectedCipher !== undefined && (state.notes[host] || '') !== expectedCipher)
      throw new Error('account-note-conflict');
    if (!state.notes[host] && Object.keys(state.notes).length >= ACCOUNT_WORKSPACE_LIMITS.notes)
      throw new Error('account-limit');
    if (encrypted) state.notes[host] = encrypted;
    else delete state.notes[host];
  });
}

/** Append one matching-rule entry without losing concurrent manual edits. */
export async function appendAccountNote(domain: string, entry: string): Promise<boolean> {
  const host = normalizeDomain(domain);
  const line = entry.trim().replace(/[\r\n]+/g, ' ');
  if (!safeAccountUrl(host) || !line || line.length > 500) throw new Error('account-invalid-note');
  let appended = false;
  await mutateWorkspace(async (state) => {
    await requireUnlocked();
    const cipher = state.notes[host];
    const existing = cipher ? await decryptAccountNote(cipher) : '';
    if (existing.split(/\r?\n/).includes(line)) return;
    const next = existing ? `${existing}\n${line}` : line;
    if (
      next.length > 2000 ||
      (!cipher && Object.keys(state.notes).length >= ACCOUNT_WORKSPACE_LIMITS.notes)
    )
      throw new Error('account-limit');
    const { encrypt } = await import('@/utils/security/crypto.js');
    state.notes[host] = `_enc_:${await encrypt(next)}`;
    appended = true;
  });
  return appended;
}

export async function saveAccountWorkflow(
  workflow: Omit<AccountWorkflow, 'id' | 'updatedAt'>,
  id?: string
): Promise<string> {
  const next: AccountWorkflow = {
    ...workflow,
    id: id || crypto.randomUUID(),
    updatedAt: Date.now(),
  };
  const validated = normalizeWorkspace({ workflows: [next] }).workflows[0];
  if (!validated || !safeAccountUrl(next.domain)) throw new Error('account-invalid-workflow');
  await mutateWorkspace((state) => {
    const index = state.workflows.findIndex((entry) => entry.id === next.id);
    if (index >= 0) {
      validated.updatedAt = Math.max(validated.updatedAt, state.workflows[index].updatedAt + 1);
      state.workflows[index] = validated;
    } else {
      if (state.workflows.length >= ACCOUNT_WORKSPACE_LIMITS.workflows)
        throw new Error('account-limit');
      state.workflows.push(validated);
    }
  });
  return next.id;
}
export async function deleteAccountWorkflow(id: string): Promise<void> {
  await mutateWorkspace((state) => {
    state.workflows = state.workflows.filter((item) => item.id !== id);
  });
}

export async function prepareEmailChange(loginId: string, addressId: string): Promise<void> {
  await withAddressLock(() => prepareEmailChangeLocked(loginId, addressId));
}

async function prepareEmailChangeLocked(loginId: string, addressId: string): Promise<void> {
  await requireUnlocked();
  const values = await browser.storage.local.get(['loginInfo', 'addresses']);
  const login = arrayOrEmpty<CredentialsHistoryItem>(values.loginInfo).find(
    (entry) => entry && entry.id === loginId
  );
  const address = arrayOrEmpty<Address>(values.addresses).find(
    (entry) => entry && entry.id === addressId
  );
  if (
    !login ||
    !safeAccountUrl(login.domain) ||
    !address ||
    !isLiveMailboxAddress(address) ||
    normalizedEmail(login.email) === normalizedEmail(address.address)
  )
    throw new Error('account-invalid-target');
  await mutateWorkspace((state) => {
    const pending = state.changes.find(
      (entry) => entry.loginId === loginId && entry.status === 'prepared'
    );
    if (pending) throw new Error('account-change-pending');
    // Never evict a pending change to make space for another one.
    if (state.changes.length >= ACCOUNT_WORKSPACE_LIMITS.changes) {
      const completed = state.changes.findIndex((entry) => entry.status !== 'prepared');
      if (completed < 0) throw new Error('account-limit');
      state.changes.splice(completed, 1);
    }
    const task: EmailChangeTask = {
      id: crypto.randomUUID(),
      loginId,
      domain: normalizeDomain(login.domain),
      fromEmail: login.email || '',
      toEmail: address.address,
      toAddressId: address.id,
      status: 'prepared',
      updatedAt: Date.now(),
    };
    state.changes.push(task);
    return task;
  }, persistWorkspaceTaskChange);
}

/** Address, task, and rule budget commit together for actual status transitions. */
async function persistWorkspaceTaskChange(
  state: AccountWorkspace,
  task: EmailChangeTask,
  logins?: CredentialsHistoryItem[]
): Promise<void> {
  const patch = { [ACCOUNT_WORKSPACE_KEY]: state, ...(logins ? { loginInfo: logins } : {}) };
  const { commitAddressRuleChanges, loadAddressTagRules } = await import(
    '@/features/address/address-automation.js'
  );
  const rules = (await loadAddressTagRules()).filter(
    (rule) => rule.trigger === 'workspace.changed'
  );
  if (!rules.length) return writeWithRetry(patch);
  const { getRawAddresses, setAddresses } = await import('@/utils/storage/storage-keys.js');
  const addresses = await getRawAddresses();
  await commitAddressRuleChanges((apply) => {
    const updated = addresses.map((address) =>
      address.id === task.toAddressId &&
      normalizedEmail(address.address) === normalizedEmail(task.toEmail)
        ? apply(address, 'workspace.changed', task.domain, { workspaceStatus: task.status })
        : address
    );
    return {
      value: undefined,
      write: (automation) =>
        updated.some((address, index) => address !== addresses[index])
          ? setAddresses(updated, {
              ...patch,
              ...automation,
              [UNDO_GENERATION_KEY]: crypto.randomUUID(),
            })
          : writeWithRetry({ ...patch, ...automation }),
    };
  }, rules);
}

/** User attestation updates ONLY the saved account; no website request is made. */
export async function finishEmailChange(
  id: string,
  confirmed: boolean,
  expected?: {
    domain: string;
    updatedAt: number;
  }
): Promise<void> {
  await withAddressLock(() =>
    withLock('vault_rekey_lock', () =>
      withLock(LOCKS.LOGIN_INFO, async () => {
        await withLock('account_workspace_lock', async () => {
          await requireUnlocked();
          const state = await loadAccountWorkspace();
          const task = state.changes.find(
            (entry) => entry.id === id && entry.status === 'prepared'
          );
          if (
            !task ||
            (expected && (task.domain !== expected.domain || task.updatedAt !== expected.updatedAt))
          )
            throw new Error('account-change-stale');
          const values = await browser.storage.local.get(['loginInfo', 'addresses']);
          const logins = arrayOrEmpty<CredentialsHistoryItem>(values.loginInfo);
          const login = logins.find((entry) => entry && entry.id === task.loginId);
          if (confirmed) {
            const address = arrayOrEmpty<Address>(values.addresses).find(
              (entry) => entry && entry.id === task.toAddressId
            );
            if (
              !login ||
              normalizeDomain(login.domain) !== task.domain ||
              normalizedEmail(login.email) !== normalizedEmail(task.fromEmail) ||
              !isLiveMailboxAddress(address) ||
              normalizedEmail(address.address) !== normalizedEmail(task.toEmail)
            )
              throw new Error('account-change-stale');
            const previousEmails = [
              ...new Set(
                [
                  ...arrayOrEmpty<string>(login.previousEmails).filter(
                    (email) => typeof email === 'string' && email.length <= 254
                  ),
                  task.fromEmail,
                ].filter(Boolean)
              ),
            ].slice(-20);
            const updated = logins.map((entry) =>
              entry?.id === task.loginId
                ? {
                    ...entry,
                    email: task.toEmail,
                    addressId: task.toAddressId,
                    previousEmails,
                    emailVerificationStatus: 'confirmed' as const,
                    emailVerifiedAt: Date.now(),
                  }
                : entry
            );
            task.status = 'confirmed';
            task.updatedAt = Date.now();
            // One storage write commits login and task together; no decrypted
            // credential from a UI prop ever replaces the raw stored password.
            await persistWorkspaceTaskChange(state, task, updated);
          } else {
            task.status = 'cancelled';
            task.updatedAt = Date.now();
            await persistWorkspaceTaskChange(state, task);
          }
        });
      })
    )
  );
}

export interface AddressDependencies {
  logins: CredentialsHistoryItem[];
  pending: CredentialsHistoryItem[];
  identities: Identity[];
  sites: string[];
  mailboxRules: MailboxRule[];
  siteRules: SiteRule[];
  changes: EmailChangeTask[];
}
export function addressDependencies(
  address: Address,
  data: {
    logins: CredentialsHistoryItem[];
    identities: Identity[];
    profiles: Record<string, SiteProfile>;
    mailboxRules: MailboxRule[];
    siteRules: SiteRule[];
    changes: EmailChangeTask[];
  }
): AddressDependencies {
  const email = normalizedEmail(address.address);
  const logins = data.logins.filter(
    (login) =>
      isObjectRecord(login) &&
      typeof login.domain === 'string' &&
      (login.addressId === address.id ||
        normalizedEmail(login.email) === email ||
        arrayOrEmpty<string>(login.previousEmails).some(
          (value) => normalizedEmail(value) === email
        ))
  );
  const sites = new Set(logins.map((login) => normalizeDomain(login.domain)).filter(Boolean));
  for (const profile of Object.values(data.profiles))
    if (
      profile &&
      typeof profile.domain === 'string' &&
      (profile.lastAddressId === address.id || normalizedEmail(profile.lastEmail) === email)
    )
      sites.add(normalizeDomain(profile.domain));
  return {
    logins,
    pending: logins.filter(
      (login) =>
        login.emailVerificationStatus === 'pending' ||
        ['pending_submit', 'submitted', 'undetected', 'failed'].includes(login.signupStatus || '')
    ),
    identities: data.identities.filter(
      (identity) => identity && normalizedEmail(identity.preferredEmail) === email
    ),
    sites: [...sites],
    mailboxRules: data.mailboxRules.filter(
      (rule) =>
        rule &&
        (!Array.isArray(rule.recipientAllowlist) ||
          !rule.recipientAllowlist.length ||
          rule.recipientAllowlist.some(
            (recipient) =>
              normalizedEmail(recipient) === email ||
              normalizedEmail(recipient).replace(/^@/, '') === email.split('@')[1]
          ))
    ),
    siteRules: data.siteRules.filter(
      (rule) =>
        rule &&
        typeof rule.domainPattern === 'string' &&
        [...sites].some((domain) =>
          rule.includeSubdomains === false
            ? normalizeDomain(domain) === normalizeDomain(rule.domainPattern.replace(/^\*\./, ''))
            : hostMatchesDomainScope(domain, rule.domainPattern.replace(/^\*\./, ''))
        )
    ),
    changes: data.changes.filter(
      (task) =>
        task.status === 'prepared' &&
        (normalizedEmail(task.fromEmail) === email || normalizedEmail(task.toEmail) === email)
    ),
  };
}
