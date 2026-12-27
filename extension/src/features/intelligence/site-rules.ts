import {
  type AutomationCommit,
  type AutomationPermit,
  readImmediateRuleTiming,
  withAutomationTransaction,
} from '@/features/automation/action-budget.js';
import { preserveRuleActionOrder, ruleActionList } from '@/features/automation/action-format.js';
import { projectAllowedActions } from '@/features/automation/action-runner.js';
import {
  type ActionMatchGuards,
  actionMatchAllowed,
  explainActionMatch,
  SITE_GUARD_ACTIONS,
  validActionMatchGuards,
} from '@/features/automation/action-text-guards.js';
import { automationDigest } from '@/features/automation/execution-policy.js';
import {
  explainMatchCondition,
  type MatchConditionGroup,
  matchCheck,
  matchesConditionGroup,
  validMatchConditionTree,
} from '@/features/automation/match-conditions.js';
import type { PreviewChange } from '@/features/automation/preview-changes.js';
import { automationRuleArea, readAutomationStorage } from '@/features/automation/rule-storage.js';
import {
  type RuleRunResult,
  recordImmediateAutomationRun,
} from '@/features/automation/run-history.js';
/**
 * Site rules engine - if site matches X → identity Y + provider Z + auto-archive after N days.
 * Local-only power-user automation (not a vault).
 */

import { browser } from 'wxt/browser';
import type { DeferredRuleTiming } from '@/features/automation/engine.js';
import { evaluateRules } from '@/features/automation/engine.js';
import { siteRuleModel } from '@/features/automation/rule-model.js';
import { isFeatureEnabled } from '@/features/settings/feature-mode.js';
import { addActivityEvent } from '@/utils/activity/activity-tracker.js';
import {
  getAutofillBlocklist,
  isBlockedByList,
  normalizeBlocklistDomain,
  notifyAutofillBlocklistChanged,
} from '@/utils/content/autofill-blocklist.js';
import { logError } from '@/utils/logger.js';
import { withLock } from '@/utils/mutex.js';
import { getRootDomain } from '@/utils/security/root-domain.js';
import { createLockedListRepository } from '@/utils/storage/storage-repository.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { hostMatchesDomainScope } from '@/utils/validation.js';
import {
  normalizeRuleDomain,
  type SiteIdentityOverrides,
  validArchiveDays,
  validRuleTiming,
  validSiteIdentityOverrides,
} from './rule-validation.js';
import { normalizeDomain } from './storage.js';

export interface SiteRule {
  executionTiming?: DeferredRuleTiming;
  workflowId?: string;
  workflowTrigger?: SiteWorkflowTrigger;
  blocklist?: 'add' | 'remove';
  id: string;
  name: string;
  enabled: boolean;
  /** Domain match: exact host, suffix (example.com), or *.example.com */
  domainPattern: string;
  conditionTree?: MatchConditionGroup<SiteMatchCondition>;
  /** Existing rules include subdomains; new rules can opt into exact-host scope. */
  includeSubdomains?: boolean;
  matchRootDomain?: true;
  identityId?: string | null;
  providerId?: string | null;
  /** Archive the inbox used on this site after N days (null/0 = off) */
  autoArchiveDays?: number | null;
  otpAutofill?: 'off' | 'off-checkout';
  autofill?: 'off';
  formScanning?: 'off';
  identityOverrides?: SiteIdentityOverrides;
  notifications?: 'notify' | 'silence';
  actionGuards?: ActionMatchGuards<SiteActionCondition>;
  addressReuse?: 'replay' | 'generate';
  addressReuseAfterSignup?: true;
  manualSubmitAfterLogin?: true;
  continueMatching?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type SiteMatchCondition = {
  field: 'domain' | 'host' | 'siteRoot';
  text: string;
};
export type SiteActionCondition = SiteMatchCondition | string;

function validSiteMatchLeaf(leaf: unknown): leaf is SiteMatchCondition {
  if (
    !leaf ||
    typeof leaf !== 'object' ||
    Array.isArray(leaf) ||
    !Object.keys(leaf).every((key) => key === 'field' || key === 'text')
  )
    return false;
  const { field, text } = leaf as Partial<SiteMatchCondition>;
  if (typeof text !== 'string' || text.length > 253) return false;
  const scope = normalizeRuleDomain(text);
  return (
    !!scope &&
    (field === 'domain' ||
      (field === 'host' && !scope.startsWith('*.')) ||
      (field === 'siteRoot' && getRootDomain(scope) === scope))
  );
}

export function validSiteMatchConditions(value: unknown): value is SiteRule['conditionTree'] {
  return value === undefined || validMatchConditionTree(value, validSiteMatchLeaf);
}

export interface SiteRuleMatch {
  rule: SiteRule;
  domain: string;
}

const KEY = 'siteRules';
const SCHEDULE_KEY = 'siteRuleArchiveSchedule';
const MAX_RULES = 40;
export const SITE_RULE_ARCHIVE_ALARM = 'siteRuleArchive';
const ARCHIVE_MIN_DELAY_MS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function validSiteActionGuards(value: unknown): value is SiteRule['actionGuards'] {
  return validActionMatchGuards<SiteActionCondition>(value, SITE_GUARD_ACTIONS, (leaf) =>
    typeof leaf === 'string' ? !!normalizeRuleDomain(leaf) : validSiteMatchLeaf(leaf)
  );
}

function parseSiteRules(value: unknown): SiteRule[] {
  return Array.isArray(value)
    ? value.filter(
        (rule): rule is SiteRule =>
          !!rule &&
          typeof rule === 'object' &&
          typeof (rule as SiteRule).id === 'string' &&
          typeof (rule as SiteRule).domainPattern === 'string' &&
          validSiteMatchConditions((rule as SiteRule).conditionTree) &&
          validRuleTiming((rule as SiteRule).executionTiming, !!(rule as SiteRule).workflowId) &&
          validSiteWorkflowReference((rule as SiteRule).workflowId) &&
          validSiteWorkflowTrigger(
            (rule as SiteRule).workflowTrigger,
            (rule as SiteRule).workflowId
          ) &&
          validSiteBlocklistAction((rule as SiteRule).blocklist) &&
          validSiteActionGuards((rule as SiteRule).actionGuards) &&
          validSiteIdentityOverrides((rule as SiteRule).identityOverrides) &&
          validSiteEventPreferences(rule as SiteRule)
      )
    : [];
}

export function validSiteEventPreferences(rule: Partial<SiteRule>) {
  return (
    (rule.addressReuseAfterSignup === undefined ||
      (rule.addressReuseAfterSignup === true &&
        (rule.addressReuse === 'generate' || rule.addressReuse === 'replay'))) &&
    (rule.manualSubmitAfterLogin === undefined || rule.manualSubmitAfterLogin === true)
  );
}

const SITE_SIGNUP_PREFERENCES = 'automationSiteSignupPreferences';

async function readSiteSignupPreferences() {
  const raw = (await browser.storage.local.get(SITE_SIGNUP_PREFERENCES))[SITE_SIGNUP_PREFERENCES];
  return new Map<string, { id: string; revision: number }>(
    Array.isArray(raw)
      ? raw
          .filter(
            (entry) =>
              Array.isArray(entry) &&
              typeof entry[0] === 'string' &&
              typeof entry[1]?.id === 'string' &&
              Number.isFinite(entry[1].revision)
          )
          .slice(-256)
      : []
  );
}

/** Lookups use only the preference captured for the exact site and current rule revision. */
export async function siteReuseRulesAfterSignup(
  domain: string,
  value: unknown,
  forSignup: boolean
) {
  const stored = forSignup
    ? (await readSiteSignupPreferences()).get(normalizeDomain(domain))
    : undefined;
  return parseSiteRules(value).filter(
    (rule) =>
      !rule.addressReuseAfterSignup ||
      (stored?.id === rule.id && stored.revision === rule.updatedAt)
  );
}

/** Called under the same execution transaction that commits the signup outcome. */
export async function stageSiteSignupPreference(host: string, permit: AutomationPermit) {
  const domain = normalizeDomain(host);
  if (!domain || !(await isFeatureEnabled('automation'))) return undefined;
  const rules = (await loadSiteRules()).filter((rule) => rule.addressReuseAfterSignup);
  if (!rules.length) return undefined;
  const preferences = await readSiteSignupPreferences();
  const current = preferences.get(domain);
  const target = await automationDigest(domain);
  const selected = matchStoredSiteRules(
    domain,
    rules,
    (rule) =>
      !rule.addressReuse ||
      (current?.id === rule.id && current.revision === rule.updatedAt) ||
      permit(
        `site:${rule.id}`,
        rule.updatedAt,
        1,
        false,
        rule.executionTiming,
        'addressReuse',
        target
      )
  ).find(({ rule }) => rule.addressReuse)?.rule;
  if (!selected || (current?.id === selected.id && current.revision === selected.updatedAt))
    return undefined;
  preferences.delete(domain);
  preferences.set(domain, { id: selected.id, revision: selected.updatedAt });
  return {
    rule: selected,
    patch: { [SITE_SIGNUP_PREFERENCES]: [...preferences].slice(-256) },
  };
}

export function validSiteBlocklistAction(value: unknown): value is SiteRule['blocklist'] {
  return value === undefined || value === 'add' || value === 'remove';
}

export function validSiteWorkflowReference(value: unknown): value is SiteRule['workflowId'] {
  return (
    value === undefined || (typeof value === 'string' && !!value.trim() && value.length <= 128)
  );
}

export const SITE_WORKFLOW_TRIGGERS = [
  'site.visited',
  'autofill.completed',
  'signup.completed',
  'verification.completed',
  'otp.filled',
  'verification.linkOpened',
] as const;
export type SiteWorkflowTrigger = (typeof SITE_WORKFLOW_TRIGGERS)[number];

export const DELAYED_SITE_WORKFLOWS_KEY = 'automationDelayedSiteWorkflows';
const DELAYED_SITE_WORKFLOW_LIMIT = 256;

type DelayedSiteWorkflow = {
  key: string;
  host: string;
  trigger: SiteWorkflowTrigger;
  ruleId: string;
  revision: number;
  workflowRevision: number;
  due: number;
  /** Set once a due job is refused, to bound how long it keeps being retried. */
  firstDue?: number;
};

const DELAYED_SITE_WORKFLOW_RETRY_MS = 5 * 60_000;

async function readDelayedSiteWorkflows(now: number) {
  const raw = (await browser.storage.local.get(DELAYED_SITE_WORKFLOWS_KEY))[
    DELAYED_SITE_WORKFLOWS_KEY
  ];
  const jobs = new Map<string, DelayedSiteWorkflow>();
  if (!Array.isArray(raw)) return jobs;
  for (const job of raw.slice(0, DELAYED_SITE_WORKFLOW_LIMIT)) {
    if (
      job &&
      typeof job.key === 'string' &&
      typeof job.ruleId === 'string' &&
      typeof job.host === 'string' &&
      normalizeRuleDomain(job.host) === job.host &&
      !job.host.startsWith('*.') &&
      SITE_WORKFLOW_TRIGGERS.includes(job.trigger) &&
      Number.isFinite(job.revision) &&
      Number.isFinite(job.workflowRevision) &&
      Number.isFinite(job.due) &&
      job.due > now - 7 * 86_400_000
    )
      jobs.set(job.key, job);
  }
  return jobs;
}

export async function nextDelayedSiteWorkflowAt(now: number) {
  return Math.min(
    Infinity,
    ...Array.from((await readDelayedSiteWorkflows(now)).values(), ({ due }) => due)
  );
}

export function validSiteWorkflowTrigger(
  value: unknown,
  workflowId: unknown
): value is SiteRule['workflowTrigger'] {
  return (
    value === undefined ||
    (!!workflowId && SITE_WORKFLOW_TRIGGERS.some((trigger) => trigger === value))
  );
}

const siteRulesRepository = () =>
  createLockedListRepository<SiteRule>(automationRuleArea(), KEY, {
    maxItems: MAX_RULES,
    overflow: 'reject',
    lockName: 'site_rules_lock',
    onSaved: async (previous, next) => {
      await reconcileArchiveSchedulesForRuleSet(previous, next, 'site');
    },
    parse: parseSiteRules,
    preserveUnparsed: true,
  });

function hostMatchesPattern(domain: string, pattern: string, includeSubdomains = true): boolean {
  const d = normalizeDomain(domain);
  let p = (pattern || '').toLowerCase().trim();
  if (!d || !p) return false;

  const isWildcard = p.startsWith('*.');
  if (isWildcard) p = p.slice(2);

  p =
    normalizeDomain(p) ||
    p
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      .replace(/^www\./, '');

  // Wildcard and parent-domain rules have the same safe scope: the parent
  // itself plus its subdomains, except when the parent is a shared suffix.
  return includeSubdomains ? hostMatchesDomainScope(d, p) : d === p;
}

export async function loadSiteRules(): Promise<SiteRule[]> {
  try {
    return await siteRulesRepository().load();
  } catch (error) {
    logError(
      'Failed to load site rules',
      undefined,
      error instanceof Error ? error : new Error(String(error))
    );
    return [];
  }
}

export async function saveSiteRules(rules: SiteRule[]): Promise<void> {
  await siteRulesRepository().save(rules);
}

export async function upsertSiteRule(
  partial: Partial<SiteRule> & { domainPattern: string }
): Promise<SiteRule> {
  const domainPattern = normalizeRuleDomain(partial.domainPattern);
  if (!domainPattern || !validSiteActionGuards(partial.actionGuards))
    throw new Error('rule-invalid-domain');
  if (partial.matchRootDomain && getRootDomain(domainPattern) !== domainPattern)
    throw new Error('rule-invalid-domain');
  if (
    !validSiteMatchConditions(partial.conditionTree) ||
    !validSiteIdentityOverrides(partial.identityOverrides) ||
    !validRuleTiming(partial.executionTiming, !!partial.workflowId) ||
    !validSiteEventPreferences(partial)
  )
    throw new Error('rule-invalid-match');
  if (!validSiteBlocklistAction(partial.blocklist)) throw new Error('rule-invalid-match');
  if (!validSiteWorkflowReference(partial.workflowId)) throw new Error('rule-invalid-match');
  if (!validSiteWorkflowTrigger(partial.workflowTrigger, partial.workflowId))
    throw new Error('rule-invalid-match');
  if (!validArchiveDays(partial.autoArchiveDays)) throw new Error('rule-invalid-days');
  let result: SiteRule | undefined;
  await siteRulesRepository().update((rules) => {
    const now = Date.now();
    if (partial.id) {
      const idx = rules.findIndex((r) => r.id === partial.id);
      if (idx >= 0) {
        result = {
          ...rules[idx],
          ...partial,
          domainPattern,
          updatedAt: Math.max(now, (rules[idx].updatedAt ?? 0) + 1),
        };
        preserveRuleActionOrder(rules[idx], result);
        const next = [...rules];
        next[idx] = result;
        return next;
      }
      // Toggling a stale row must not resurrect a rule deleted in another window.
      throw new Error('rule-not-found');
    }
    result = {
      id: `rule_${now}_${Math.random().toString(36).slice(2, 8)}`,
      name: partial.name || partial.domainPattern,
      enabled: partial.enabled !== false,
      domainPattern,
      conditionTree: partial.conditionTree,
      includeSubdomains: partial.includeSubdomains ?? true,
      matchRootDomain: partial.matchRootDomain,
      identityId: partial.identityId ?? null,
      providerId: partial.providerId ?? null,
      autoArchiveDays: partial.autoArchiveDays ?? null,
      otpAutofill: partial.otpAutofill,
      autofill: partial.autofill,
      formScanning: partial.formScanning,
      identityOverrides: partial.identityOverrides,
      blocklist: partial.blocklist,
      workflowId: partial.workflowId,
      workflowTrigger: partial.workflowTrigger,
      notifications: partial.notifications,
      addressReuse: partial.addressReuse,
      addressReuseAfterSignup: partial.addressReuseAfterSignup,
      manualSubmitAfterLogin: partial.manualSubmitAfterLogin,
      actionGuards: partial.actionGuards,
      continueMatching: partial.continueMatching,
      executionTiming: partial.executionTiming,
      createdAt: now,
      updatedAt: now,
    };
    return [result, ...rules];
  });
  return result as SiteRule;
}

export async function deleteSiteRule(id: string): Promise<void> {
  await siteRulesRepository().removeWhere((rule) => rule.id === id);
}

export async function moveSiteRule(id: string, delta: -1 | 1): Promise<void> {
  await siteRulesRepository().update((rules) => {
    const index = rules.findIndex((rule) => rule.id === id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= rules.length) return rules;
    const next = [...rules];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    return next;
  });
}

export async function matchingSiteRules(domain: string): Promise<SiteRuleMatch[]> {
  if (!(await isFeatureEnabled('automation'))) return [];
  return matchStoredSiteRules(domain, await loadSiteRules());
}

/** Consent-sensitive lookups propagate storage failures so the caller leaves submission manual. */
export async function siteRequiresManualSubmit(domain: string): Promise<boolean> {
  if (!(await isFeatureEnabled('automation'))) return false;
  return matchStoredSiteRules(domain, await siteRulesRepository().load()).some(
    ({ rule }) => rule.manualSubmitAfterLogin === true
  );
}

export function matchStoredSiteRules(
  domain: string,
  value: unknown,
  accepts?: (rule: SiteRule) => boolean
): SiteRuleMatch[] {
  const d = normalizeDomain(domain);
  if (!d) return [];
  function guarded(source: SiteRule) {
    if (!source.actionGuards) return source;
    return projectAllowedActions('siteRules', source, ({ kind }) =>
      actionMatchAllowed(
        source.actionGuards?.[kind as (typeof SITE_GUARD_ACTIONS)[number]],
        (leaf) => siteConditionMatches(d, leaf)
      )
    );
  }
  let selected: SiteRule | undefined;
  const matches: SiteRuleMatch[] = [];
  for (const { rule } of evaluateRules(
    parseSiteRules(value),
    'site.lookup',
    siteRuleModel,
    (candidate) => siteRuleMatches(d, candidate),
    undefined,
    accepts
      ? ({ source }) => {
          selected = guarded(source);
          return accepts(selected);
        }
      : undefined
  ))
    matches.push({ rule: selected ?? guarded(rule.source), domain: d });
  return matches;
}

type SiteEffect =
  | 'identityId'
  | 'identityOverrides'
  | 'providerId'
  | 'addressReuse'
  | 'notifications'
  | 'autoArchiveDays';

function projectSiteBlocklist(exact: string, blocklist: string[], action: SiteRule['blocklist']) {
  if (action === 'add')
    return isBlockedByList(exact, blocklist) ? blocklist : [...blocklist, exact];
  if (action !== 'remove') return blocklist;
  const kept = blocklist.filter((entry) => normalizeBlocklistDomain(entry) !== exact);
  return kept.length === blocklist.length ? blocklist : kept;
}

export async function previewSiteRule(
  host: string,
  draft: SiteRule,
  rules: SiteRule[],
  now = Date.now()
) {
  const [timing, blocklist, timingTarget] = await Promise.all([
    readImmediateRuleTiming(now),
    getAutofillBlocklist(),
    automationDigest(normalizeDomain(host)),
  ]);
  const matches = matchStoredSiteRules(host, rules).map(({ rule }) => rule);
  const normalizedHost = normalizeDomain(host);
  const match = (leaf: SiteActionCondition) => siteConditionMatches(normalizedHost, leaf);
  const describe = (leaf: SiteActionCondition) => ({
    labelKey:
      typeof leaf === 'string' || leaf.field === 'domain'
        ? 'intelligence.ruleDomainLabel'
        : leaf.field === 'siteRoot'
          ? 'automation.siteRoot'
          : 'automation.matchHostExactly',
    expected: typeof leaf === 'string' ? leaf : leaf.text,
  });
  const checks = [
    matchCheck(
      'intelligence.ruleDomainLabel',
      sitePatternMatches(host, draft),
      draft.domainPattern
    ),
    ...(draft.conditionTree ? explainMatchCondition(draft.conditionTree, match, describe) : []),
  ];
  const trigger = draft.workflowTrigger ?? 'site.visited';
  const workflow = draft.workflowId
    ? await planSiteWorkflowReviews(
        host,
        [trigger],
        (id, revision, actions, _mutates, policy, channel, target) =>
          !actions || timing(id, revision, policy, channel, target) <= now,
        undefined,
        undefined,
        rules
      )
    : undefined;
  const delayed = (
    workflow?.patch?.[DELAYED_SITE_WORKFLOWS_KEY] as DelayedSiteWorkflow[] | undefined
  )?.find((job) => job.ruleId === draft.id && job.host === host && job.trigger === trigger);
  const actions = ruleActionList('siteRules', draft)
    .filter(({ kind }) => draft[kind as (typeof SITE_GUARD_ACTIONS)[number]])
    .map(({ kind }) => {
      const field = kind as (typeof SITE_GUARD_ACTIONS)[number];
      const privacy =
        field === 'otpAutofill' ||
        field === 'autofill' ||
        field === 'formScanning' ||
        field === 'manualSubmitAfterLogin';
      const eligibleAt = privacy
        ? now
        : timing(`site:${draft.id}`, draft.updatedAt, draft.executionTiming, field, timingTarget);
      const exact = normalizeBlocklistDomain(host);
      const wouldChange = (rule: SiteRule) =>
        field !== 'blocklist' ||
        projectSiteBlocklist(exact, blocklist, rule.blocklist) !== blocklist;
      const winner = (
        privacy
          ? matches
          : matchStoredSiteRules(
              host,
              rules,
              (rule) =>
                !rule[field] ||
                !wouldChange(rule) ||
                timing(
                  `site:${rule.id}`,
                  rule.updatedAt,
                  rule.executionTiming,
                  field,
                  timingTarget
                ) <= now
            ).map(({ rule }) => rule)
      ).find((rule) => rule[field]);
      const applies = winner?.id === draft.id && wouldChange(winner);
      const changes: PreviewChange[] = [];
      if (applies && field === 'blocklist') {
        const projected = projectSiteBlocklist(exact, blocklist, winner.blocklist);
        const hasExactEntry = (entries: string[]) =>
          entries.some((entry) => normalizeBlocklistDomain(entry) === exact);
        changes.push(
          {
            labelKey: 'automation.previewBlocklistEntry',
            before: hasExactEntry(blocklist),
            after: hasExactEntry(projected),
          },
          {
            labelKey: 'automation.previewBlockedByList',
            before: isBlockedByList(exact, blocklist),
            after: isBlockedByList(exact, projected),
          }
        );
      }
      const outcome =
        field === 'workflowId'
          ? delayed
            ? 'deferred'
            : workflow?.ruleResults?.some(({ id }) => id === draft.id)
              ? 'review'
              : 'skipped'
          : applies
            ? field === 'manualSubmitAfterLogin' ||
              (field === 'addressReuse' && draft.addressReuseAfterSignup)
              ? 'event'
              : 'ready'
            : 'skipped';
      return {
        kind: field,
        outcome,
        eligibleAt: delayed && field === 'workflowId' ? delayed.due : eligibleAt,
        checks: explainActionMatch(draft.actionGuards?.[field], match, describe),
        ...(changes.length ? { changes } : {}),
      };
    });
  return { matches, actions, checks };
}

/** Privacy opt-outs remain authoritative and are resolved separately as read-only policy. */
export async function executeStoredSiteRule(
  domain: string,
  value: unknown,
  field: SiteEffect,
  count: number | ((rule: SiteRule) => number) = 1
): Promise<SiteRuleMatch | undefined> {
  if (!Array.isArray(value) || !value.length || count === 0) return undefined;
  const started = Date.now();
  try {
    const timingTarget = await automationDigest(normalizeDomain(domain));
    return await withAutomationTransaction(async (permit, commit) => {
      let selected = false;
      let completedActions = 0;
      const match = matchStoredSiteRules(domain, value, (rule) => {
        if (selected) return true;
        const matchesField = Boolean(rule[field]);
        if (matchesField && field === 'addressReuse' && rule.addressReuseAfterSignup) {
          selected = true;
          return true;
        }
        const actions = matchesField ? (typeof count === 'number' ? count : count(rule)) : 0;
        if (
          !permit(
            `site:${rule.id}`,
            rule.updatedAt ?? 0,
            actions,
            field === 'autoArchiveDays',
            rule.executionTiming,
            field,
            timingTarget
          )
        )
          return false;
        selected = matchesField;
        completedActions += actions;
        return true;
      }).find(({ rule }) => rule[field]);
      const activity =
        field !== 'autoArchiveDays'
          ? {
              triggers: ['site.lookup' as const],
              plannedActions: completedActions,
              completedActions,
              failedActions: 0,
              ruleResults: match
                ? [
                    {
                      scope: 'site' as const,
                      id: match.rule.id,
                      name: match.rule.name,
                      revision: match.rule.updatedAt,
                      completed: completedActions,
                      failed: 0,
                      durationMs: Math.max(0, Date.now() - started),
                    },
                  ]
                : undefined,
            }
          : undefined;
      await commit(async (patch) => {
        if (Object.keys(patch).length) await writeWithRetry(patch);
      }, activity);
      return match;
    });
  } catch (error) {
    logError('Failed to select site automation preference', error);
    return undefined;
  }
}

export async function executeSiteRule(domain: string, field: SiteEffect, count = 1) {
  if (!(await isFeatureEnabled('automation'))) return undefined;
  return executeStoredSiteRule(domain, await loadSiteRules(), field, count);
}

export async function applySiteVisitBlocklist(domain: string): Promise<boolean> {
  const host = normalizeRuleDomain(domain);
  if (!host || host.startsWith('*.') || !(await isFeatureEnabled('automation'))) return false;
  if (!(await loadSiteRules()).some((rule) => rule.enabled && rule.blocklist)) return false;
  const timingTarget = await automationDigest(normalizeDomain(host));

  const changed = await withAutomationTransaction((permit, commit) =>
    withLock('site_rules_lock', () =>
      withLock('autofill_blocklist_lock', async () => {
        if (!(await isFeatureEnabled('automation'))) return false;
        const blocklist = await getAutofillBlocklist();
        const exact = normalizeBlocklistDomain(host);
        let updated = blocklist;
        let selected = false;
        let selectedRule: SiteRule | undefined;
        matchStoredSiteRules(host, await loadSiteRules(), (rule) => {
          if (selected || !rule.blocklist) return true;
          updated = projectSiteBlocklist(exact, blocklist, rule.blocklist);
          if (
            !permit(
              `site:${rule.id}`,
              rule.updatedAt,
              Number(updated !== blocklist),
              false,
              rule.executionTiming,
              'blocklist',
              timingTarget
            )
          ) {
            updated = blocklist;
            return false;
          }
          selected = true;
          selectedRule = rule;
          return true;
        });
        const changed = updated !== blocklist;
        const undo = { labels: [], expiries: [], blocklist: { before: blocklist, after: updated } };
        const activity = changed
          ? {
              triggers: ['site.visited' as const],
              plannedActions: 1,
              completedActions: 1,
              failedActions: 0,
              ruleResults: selectedRule
                ? [
                    {
                      scope: 'site' as const,
                      id: selectedRule.id,
                      name: selectedRule.name,
                      revision: selectedRule.updatedAt,
                      completed: 1,
                      failed: 0,
                    },
                  ]
                : undefined,
              undo: JSON.stringify(undo).length <= 8192 ? undo : undefined,
            }
          : undefined;
        await commit(async (patchData) => {
          const patch = {
            ...patchData,
            ...(changed ? { autofillBlocklist: updated } : {}),
          };
          if (Object.keys(patch).length) await writeWithRetry(patch);
        }, activity);
        return changed;
      })
    )
  );
  if (changed) await notifyAutofillBlocklistChanged();
  return changed;
}

export async function queueSiteWorkflow(
  domain: string,
  trigger: SiteWorkflowTrigger
): Promise<boolean> {
  if (!(await isFeatureEnabled('automation'))) return false;
  if (!(await loadSiteRules()).some((rule) => rule.enabled && rule.workflowId)) return false;
  return withAutomationTransaction((permit, commit) =>
    commitSiteWorkflowReview(domain, trigger, permit, commit)
  );
}

async function commitSiteWorkflowReview(
  domain: string,
  trigger: SiteWorkflowTrigger,
  permit: AutomationPermit,
  commit: AutomationCommit,
  resume?: { job: DelayedSiteWorkflow; remaining: DelayedSiteWorkflow[] }
) {
  const planned = await planSiteWorkflowReviews(domain, [trigger], permit, undefined, resume?.job);
  await commit(
    async (budget) => {
      // A job refused by a window, cooldown or quota waits instead of being lost.
      const firstDue = resume?.job.firstDue ?? resume?.job.due ?? 0;
      const retry =
        resume && planned.refused && Date.now() - firstDue < 7 * 86_400_000
          ? [{ ...resume.job, firstDue, due: Date.now() + DELAYED_SITE_WORKFLOW_RETRY_MS }]
          : [];
      const patch = {
        ...budget,
        ...planned.patch,
        ...(resume ? { [DELAYED_SITE_WORKFLOWS_KEY]: [...resume.remaining, ...retry] } : {}),
      };
      if (Object.keys(patch).length) await writeWithRetry(patch);
    },
    {
      triggers: planned.triggers,
      plannedActions: planned.triggers.length,
      completedActions: planned.triggers.length,
      failedActions: 0,
      ruleResults: planned.ruleResults,
      undo: planned.reviewIds?.length
        ? { reviews: planned.reviewIds, labels: [], expiries: [] }
        : undefined,
    }
  );
  return planned.triggers.length > 0;
}

export async function drainDelayedSiteWorkflows(now = Date.now()) {
  if (!(await isFeatureEnabled('automation'))) return;
  const jobs = [...(await readDelayedSiteWorkflows(now)).values()]
    .filter(({ due }) => due <= now)
    .sort((a, b) => a.due - b.due);
  for (const { key } of jobs)
    await withAutomationTransaction(async (permit, commit) => {
      if (!(await isFeatureEnabled('automation'))) return;
      const pending = await readDelayedSiteWorkflows(now);
      const job = pending.get(key);
      if (!job || job.due > now) return;
      pending.delete(key);
      await commitSiteWorkflowReview(job.host, job.trigger, permit, commit, {
        job,
        remaining: [...pending.values()],
      });
    }, now);
}

/** Stage the reviews inside the caller's automation transaction. */
export async function planSiteWorkflowReviews<T extends SiteWorkflowTrigger>(
  domain: string,
  events: readonly T[],
  permit: AutomationPermit,
  pendingReviews?: import('@/features/automation/workflow-reviews.js').WorkflowReview[],
  resume?: DelayedSiteWorkflow,
  sampleRules?: SiteRule[]
): Promise<{
  triggers: T[];
  patch?: Record<string, unknown>;
  ruleResults?: RuleRunResult[];
  reviewIds?: string[];
  refused?: boolean;
}> {
  const host = normalizeRuleDomain(domain);
  const triggers: T[] = [];
  if (!host || host.startsWith('*.') || !events.length || !(await isFeatureEnabled('automation')))
    return { triggers };
  return withLock('site_rules_lock', async () => {
    const matches = matchStoredSiteRules(host, sampleRules ?? (await loadSiteRules()));
    if (!matches.some(({ rule }) => rule.workflowId)) return { triggers };
    const { loadAccountWorkspace } = await import('@/features/accounts/account-workspace.js');
    const {
      prepareSiteWorkflowReview,
      readWorkflowReviews,
      WORKFLOW_REVIEW_KEY,
      MAX_WORKFLOW_REVIEWS,
    } = await import('@/features/automation/workflow-reviews.js');
    const [{ workflows }, reviews] = await Promise.all([
      loadAccountWorkspace(),
      pendingReviews ?? readWorkflowReviews(),
    ]);
    const timingTarget = await automationDigest(normalizeDomain(host));
    const ruleResults: RuleRunResult[] = [];
    const reviewIds: string[] = [];
    const now = Date.now();
    let delayed: Map<string, DelayedSiteWorkflow> | undefined;
    let delayedChanged = false;
    let refused = false;
    for (const trigger of events) {
      for (const { rule } of matches) {
        if (!rule.workflowId || (rule.workflowTrigger ?? 'site.visited') !== trigger) continue;
        const workflow = workflows.find(
          ({ id, domain }) => id === rule.workflowId && domain === host
        );
        if (!workflow) continue;
        if (
          resume &&
          (rule.id !== resume.ruleId ||
            rule.updatedAt !== resume.revision ||
            workflow.updatedAt !== resume.workflowRevision)
        )
          continue;
        const review = prepareSiteWorkflowReview(
          host,
          { ...rule, workflowId: rule.workflowId },
          workflow.updatedAt,
          reviews
        );
        if (!review) break;
        const delay = rule.executionTiming?.delayMinutes;
        if (delay && !resume) {
          delayed ??= await readDelayedSiteWorkflows(now);
          const key = JSON.stringify([host, trigger, rule.id, rule.updatedAt, workflow.updatedAt]);
          if (!delayed.has(key) && delayed.size < DELAYED_SITE_WORKFLOW_LIMIT) {
            delayed.set(key, {
              key,
              host,
              trigger,
              ruleId: rule.id,
              revision: rule.updatedAt,
              workflowRevision: workflow.updatedAt,
              due: now + delay * 60_000,
            });
            delayedChanged = true;
          }
          break;
        }
        if (
          !permit(
            `site:${rule.id}`,
            rule.updatedAt,
            1,
            false,
            rule.executionTiming,
            'workflowId',
            timingTarget
          )
        ) {
          refused = true;
          continue;
        }
        reviews.push(review);
        reviewIds.push(review.id);
        ruleResults.push({
          scope: 'site',
          id: rule.id,
          name: rule.name,
          revision: rule.updatedAt,
          completed: 1,
          failed: 0,
        });
        triggers.push(trigger);
        break;
      }
    }
    return {
      triggers,
      ruleResults,
      reviewIds,
      refused: refused && !triggers.length,
      ...(triggers.length || delayedChanged
        ? {
            patch: {
              ...(triggers.length
                ? { [WORKFLOW_REVIEW_KEY]: reviews.slice(-MAX_WORKFLOW_REVIEWS) }
                : {}),
              ...(delayedChanged && delayed
                ? { [DELAYED_SITE_WORKFLOWS_KEY]: [...delayed.values()] }
                : {}),
            },
          }
        : {}),
    };
  });
}

/** First enabled matching rule (list order = priority). */
export async function matchSiteRule(domain: string): Promise<SiteRuleMatch | null> {
  return (await matchingSiteRules(domain))[0] ?? null;
}

export async function resolveRuleIdentityId(domain: string): Promise<string | null> {
  return (await executeSiteRule(domain, 'identityId'))?.rule.identityId || null;
}

export async function resolveRuleProviderId(domain: string): Promise<string | null> {
  return (await executeSiteRule(domain, 'providerId'))?.rule.providerId || null;
}

/**
 * Schedule an inbox for auto-archive N days from now. Shared by the site-rules
 * engine (domain → auto-archive) and the mailbox-rules engine (sender match →
 * auto-archive), both writing into the same schedule map that the periodic
 * alarm sweep (`periodic-checks.ts` → `getDueArchiveAddressIds`) consumes.
 */
export async function scheduleAddressArchiveInDays(
  addressId: string,
  days: number,
  meta?: {
    ruleId?: string;
    domain?: string;
    ruleKind?: 'site' | 'mailbox';
    ruleSignature?: string;
  },
  options?: { preserveFirstDeadline?: boolean }
): Promise<number | null> {
  if (!addressId || !validArchiveDays(days) || days <= 0) return null;
  const archiveAt = await withLock('archive_schedule_lock', async () => {
    const now = Date.now();
    const map = await loadArchiveSchedule();
    const ruleId = meta?.ruleId ?? 'site-rule';
    const ruleKind =
      meta?.ruleKind ??
      (ruleId.startsWith('inbox-rule_') || meta?.domain?.includes('@') ? 'mailbox' : 'site');
    const sources = archiveScheduleSources(map[addressId]);
    const existing = sources.find(
      (source) => source.ruleId === ruleId && source.ruleKind === ruleKind
    );
    if (
      options?.preserveFirstDeadline &&
      existing?.ruleId === ruleId &&
      Number.isFinite(existing.archiveAt)
    ) {
      return map[addressId].archiveAt;
    }
    const nextArchiveAt = now + days * DAY_MS;
    const source: ArchiveScheduleSource = {
      archiveAt: nextArchiveAt,
      ruleId,
      ruleKind,
      ruleSignature: meta?.ruleSignature,
      domain: meta?.domain ?? '',
      scheduledAt: now,
    };
    map[addressId] = combineArchiveSources([
      ...sources.filter((entry) => entry !== existing),
      source,
    ]);
    await writeWithRetry({ [SCHEDULE_KEY]: map });
    return map[addressId].archiveAt;
  });
  await scheduleNextArchiveAlarm();
  return archiveAt;
}

/** Schedule the earliest pending archive independently of email polling. */
export async function scheduleNextArchiveAlarm(): Promise<number | null> {
  return await withLock('archive_alarm_lock', async () => {
    const entries = (await isFeatureEnabled('automation'))
      ? Object.values(await loadArchiveSchedule())
      : [];
    const earliest = entries
      .map((entry) => entry.archiveAt)
      .filter((deadline) => Number.isFinite(deadline))
      .reduce<number | null>(
        (current, deadline) => (current === null ? deadline : Math.min(current, deadline)),
        null
      );
    const existing = await browser.alarms.get(SITE_RULE_ARCHIVE_ALARM);
    if (earliest === null) {
      if (existing) await browser.alarms.clear(SITE_RULE_ARCHIVE_ALARM);
      return null;
    }

    const deadline = Math.max(earliest, Date.now() + ARCHIVE_MIN_DELAY_MS);
    if (
      existing &&
      existing.periodInMinutes === undefined &&
      Math.abs((existing.scheduledTime ?? 0) - deadline) < ARCHIVE_MIN_DELAY_MS
    ) {
      return deadline;
    }
    if (existing) await browser.alarms.clear(SITE_RULE_ARCHIVE_ALARM);
    await browser.alarms.create(SITE_RULE_ARCHIVE_ALARM, { when: deadline });
    return deadline;
  });
}

/** Update or remove pending schedules when an automation rule changes. */
export async function reconcileArchiveSchedulesForRule(
  ruleId: string,
  enabled: boolean,
  days?: number | null
): Promise<void> {
  await withLock('archive_schedule_lock', async () => {
    const schedule = await loadArchiveSchedule();
    let changed = false;
    for (const [addressId, entry] of Object.entries(schedule)) {
      const sources = archiveScheduleSources(entry);
      if (!sources.some((source) => source.ruleId === ruleId)) continue;
      const next = sources.flatMap((source) => {
        if (source.ruleId !== ruleId) return [source];
        return enabled && days && days > 0
          ? [{ ...source, archiveAt: source.scheduledAt + days * DAY_MS }]
          : [];
      });
      if (next.length) schedule[addressId] = combineArchiveSources(next);
      else delete schedule[addressId];
      changed = true;
    }
    if (changed) await writeWithRetry({ [SCHEDULE_KEY]: schedule });
  });
  await scheduleNextArchiveAlarm();
}

/** Schedule auto-archive of an inbox after rule.autoArchiveDays from now. */
export async function scheduleArchiveFromRule(
  domain: string,
  addressId: string,
  address?: string
): Promise<number | null> {
  if (!addressId || !(await isFeatureEnabled('automation'))) return null;
  const sources = archiveScheduleSources((await loadArchiveSchedule())[addressId]);
  const m = await executeStoredSiteRule(
    domain,
    await loadSiteRules(),
    'autoArchiveDays',
    ({ id }) =>
      Number(!sources.some((source) => source.ruleKind === 'site' && source.ruleId === id))
  );
  const days = m?.rule.autoArchiveDays;
  if (!m || !days || days <= 0) return null;
  const result = await withLock('site_rules_lock', async () => {
    const live = (await loadSiteRules()).some(
      (rule) => rule.enabled && rule.id === m.rule.id && rule.updatedAt === m.rule.updatedAt
    );
    if (!live) return null;
    const deadline = await scheduleAddressArchiveInDays(
      addressId,
      days,
      {
        ruleId: m.rule.id,
        domain: m.domain,
        ruleKind: 'site',
        ruleSignature: archiveRuleSignature(m.rule, 'site'),
      },
      { preserveFirstDeadline: true }
    );
    return { deadline, name: m.rule.name };
  });
  if (result?.deadline && address) {
    await addActivityEvent('automation_rule', {
      website: domain,
      address,
      message: result.name,
      ruleActions: ['archive'],
    }).catch((error) => logError('Failed to record site automation', error));
  }
  if (
    result?.deadline &&
    !sources.some((source) => source.ruleId === m.rule.id && source.ruleKind === 'site')
  ) {
    await recordImmediateAutomationRun({
      triggers: ['site.lookup'],
      plannedActions: 1,
      completedActions: 1,
      failedActions: 0,
    }).catch((error) => logError('Failed to record site archive schedule', error));
  }
  return result?.deadline ?? null;
}

export interface ArchiveScheduleSource {
  archiveAt: number;
  ruleId: string;
  domain: string;
  scheduledAt: number;
  ruleKind?: 'site' | 'mailbox';
  ruleSignature?: string;
}

export interface ArchiveScheduleEntry extends ArchiveScheduleSource {
  sources?: ArchiveScheduleSource[];
}

export function archiveScheduleSources(entry?: ArchiveScheduleEntry): ArchiveScheduleSource[] {
  if (!entry) return [];
  return (entry.sources ?? [entry])
    .filter((source) => Number.isFinite(source.archiveAt) && typeof source.ruleId === 'string')
    .map(({ sources: _sources, ...source }: ArchiveScheduleEntry) => ({
      ...source,
      // Older schedules did not name their engine. Mailbox schedules recorded
      // the recipient address; site schedules recorded the website hostname.
      ruleKind:
        source.ruleKind ??
        (source.ruleId.startsWith('inbox-rule_') || (source.domain || '').includes('@')
          ? ('mailbox' as const)
          : ('site' as const)),
    }));
}

function combineArchiveSources(sources: ArchiveScheduleSource[]): ArchiveScheduleEntry {
  const earliest = sources.reduce((first, source) =>
    source.archiveAt < first.archiveAt ? source : first
  );
  return { ...earliest, sources };
}

type ArchiveRule = {
  id: string;
  enabled: boolean;
  autoArchiveDays?: number | null;
  domainPattern?: string;
  includeSubdomains?: boolean;
  matchRootDomain?: true;
  field?: string;
  contains?: string;
  senderAllowlist?: string[];
  recipientAllowlist?: string[];
  matchingVersion?: 2;
  matchAnyTerm?: boolean;
  conditionJoin?: 'any';
  conditionTree?: unknown;
  conditions?: import('./rule-validation.js').MailboxTextCondition[];
  messageType?: import('./rule-validation.js').MailboxMessageType;
  verificationCleanup?: string;
  trigger?: string;
  actionGuards?: Partial<Record<string, unknown>>;
};

export function sitePatternMatches(
  domain: string,
  rule: Pick<ArchiveRule, 'domainPattern' | 'includeSubdomains' | 'matchRootDomain'>
): boolean {
  return (
    !!rule.domainPattern &&
    (rule.matchRootDomain
      ? getRootDomain(normalizeDomain(domain)) === rule.domainPattern
      : hostMatchesPattern(domain, rule.domainPattern, rule.includeSubdomains !== false))
  );
}

export function siteRuleMatches(
  domain: string,
  rule: Pick<SiteRule, 'domainPattern' | 'includeSubdomains' | 'matchRootDomain' | 'conditionTree'>
): boolean {
  if (!sitePatternMatches(domain, rule)) return false;
  if (!rule.conditionTree) return true;
  const host = normalizeDomain(domain);
  return matchesConditionGroup(rule.conditionTree, (leaf) => siteConditionMatches(host, leaf));
}

function siteConditionMatches(host: string, leaf: SiteActionCondition): boolean | undefined {
  if (typeof leaf === 'string') return hostMatchesPattern(host, leaf);
  const { field, text } = leaf;
  const scope = normalizeRuleDomain(text);
  if (!scope) return undefined;
  if (field === 'siteRoot') return getRootDomain(host) === scope;
  return hostMatchesPattern(host, scope, field === 'domain');
}

/** Matching criteria only: changing the delay retains the first-match clock. */
export function archiveRuleSignature(rule: ArchiveRule, kind: 'site' | 'mailbox'): string {
  return JSON.stringify(
    kind === 'site'
      ? [
          rule.domainPattern,
          rule.includeSubdomains !== false,
          ...(rule.matchRootDomain ? [true] : []),
          ...(rule.conditionTree ? [rule.conditionTree] : []),
          ...(rule.actionGuards?.autoArchiveDays ? [rule.actionGuards.autoArchiveDays] : []),
        ]
      : [
          rule.field,
          rule.contains,
          rule.senderAllowlist ?? [],
          rule.recipientAllowlist ?? [],
          ...(rule.trigger && rule.trigger !== 'mail.received' ? [rule.trigger] : []),
          ...(rule.conditionJoin === 'any' ? ['any'] : []),
          ...(rule.conditionTree ? [rule.conditionTree] : []),
          ...(rule.actionGuards?.autoArchiveDays ? [rule.actionGuards.autoArchiveDays] : []),
          ...(rule.actionGuards?.verificationCleanup
            ? [rule.actionGuards.verificationCleanup]
            : []),
          ...(rule.matchAnyTerm ||
          rule.conditions?.length ||
          rule.messageType ||
          rule.verificationCleanup
            ? [
                !!rule.matchAnyTerm,
                rule.conditions ?? [],
                rule.messageType,
                rule.verificationCleanup,
              ]
            : []),
        ]
  );
}

/** Pure reconciliation also used when importing disabled automation into an isolated storage area. */
export function reconcileArchiveScheduleMap(
  map: Record<string, ArchiveScheduleEntry>,
  previous: ArchiveRule[],
  next: ArchiveRule[],
  kind: 'site' | 'mailbox'
): Record<string, ArchiveScheduleEntry> {
  const previousById = new Map(previous.map((rule) => [rule.id, rule]));
  const nextById = new Map(next.map((rule) => [rule.id, rule]));
  const result: Record<string, ArchiveScheduleEntry> = {};
  for (const [addressId, entry] of Object.entries(map)) {
    const sources = archiveScheduleSources(entry).flatMap((source) => {
      if (source.ruleKind !== kind && (source.ruleKind || !previousById.has(source.ruleId)))
        return [source];
      const rule = nextById.get(source.ruleId);
      const previousRule = previousById.get(source.ruleId);
      if (
        rule?.enabled !== true ||
        !rule.autoArchiveDays ||
        !validArchiveDays(rule.autoArchiveDays)
      )
        return [];
      if (source.ruleSignature && source.ruleSignature !== archiveRuleSignature(rule, kind))
        return [];
      if (
        previousRule &&
        archiveRuleSignature(previousRule, kind) !== archiveRuleSignature(rule, kind)
      )
        return [];
      if (
        kind === 'site' &&
        rule.domainPattern &&
        (!validSiteMatchConditions(rule.conditionTree) ||
          !siteRuleMatches(source.domain, {
            ...rule,
            domainPattern: rule.domainPattern,
            conditionTree: rule.conditionTree,
          }))
      )
        return [];
      const scheduledAt = Number.isFinite(source.scheduledAt) ? source.scheduledAt : Date.now();
      return [
        {
          ...source,
          ruleKind: kind,
          scheduledAt,
          archiveAt: scheduledAt + rule.autoArchiveDays * DAY_MS,
        },
      ];
    });
    if (sources.length) result[addressId] = combineArchiveSources(sources);
  }
  return result;
}

export async function reconcileArchiveSchedulesForRuleSet(
  previous: ArchiveRule[],
  next: ArchiveRule[],
  kind: 'site' | 'mailbox'
): Promise<void> {
  await withLock('archive_schedule_lock', async () => {
    const schedule = await loadArchiveSchedule();
    const reconciled = reconcileArchiveScheduleMap(schedule, previous, next, kind);
    if (JSON.stringify(schedule) !== JSON.stringify(reconciled))
      await writeWithRetry({ [SCHEDULE_KEY]: reconciled });
  });
  await scheduleNextArchiveAlarm();
}

export async function loadArchiveSchedule(): Promise<Record<string, ArchiveScheduleEntry>> {
  try {
    const res = (await browser.storage.local.get([SCHEDULE_KEY])) as {
      siteRuleArchiveSchedule?: Record<string, ArchiveScheduleEntry>;
    };
    return res.siteRuleArchiveSchedule || {};
  } catch (error) {
    logError('Could not read archive schedules', error);
    throw error;
  }
}

/**
 * Return inbox IDs due for auto-archive (caller performs archive).
 */
export async function getDueArchiveAddressIds(now = Date.now()): Promise<string[]> {
  const map = await loadArchiveSchedule();
  return Object.entries(map)
    .filter(([, v]) => v.archiveAt <= now)
    .map(([id]) => id);
}

/**
 * Run an archive operation against the current due set while schedule changes
 * are locked. Successful processing consumes those schedule entries; failures
 * leave them in place so the next alarm can retry.
 */
export async function processDueArchiveSchedules(
  process: (addressIds: string[]) => Promise<void>,
  now = Date.now()
): Promise<void> {
  await withLock('site_rules_lock', () =>
    withLock('mailbox_rules_lock', () =>
      withLock('archive_schedule_lock', async () => {
        if (!(await isFeatureEnabled('automation'))) return;
        const stored = await loadArchiveSchedule();
        const current = await readAutomationStorage(['siteRules', 'mailboxRules']);
        const siteRules = Array.isArray(current.siteRules)
          ? (current.siteRules as ArchiveRule[])
          : [];
        const mailboxRules = Array.isArray(current.mailboxRules)
          ? (current.mailboxRules as ArchiveRule[]).map((rule) =>
              rule.field === 'sender' && rule.matchingVersion !== 2
                ? { ...rule, field: 'senderOrRecipient' }
                : rule
            )
          : [];
        // Storage cleanup can fail after a rule edit commits. Validate the current
        // owners again here so an orphan/disabled rule can never archive an inbox.
        const schedule = reconcileArchiveScheduleMap(
          reconcileArchiveScheduleMap(stored, siteRules, siteRules, 'site'),
          mailboxRules,
          mailboxRules,
          'mailbox'
        );
        const due = Object.entries(schedule)
          .filter(([, entry]) => Number.isFinite(entry.archiveAt) && entry.archiveAt <= now)
          .map(([addressId]) => addressId);
        if (due.length === 0) {
          if (JSON.stringify(stored) !== JSON.stringify(schedule))
            await writeWithRetry({ [SCHEDULE_KEY]: schedule });
          return;
        }

        await process(due);
        for (const addressId of due) delete schedule[addressId];
        await writeWithRetry({ [SCHEDULE_KEY]: schedule });
      })
    )
  );
  await scheduleNextArchiveAlarm();
}

export async function clearArchiveSchedule(addressId: string): Promise<void> {
  let changed = false;
  await withLock('archive_schedule_lock', async () => {
    const map = await loadArchiveSchedule();
    if (!map[addressId]) return;
    delete map[addressId];
    await writeWithRetry({ [SCHEDULE_KEY]: map });
    changed = true;
  });
  if (changed) await scheduleNextArchiveAlarm();
}

export async function createSmartAliasRule(
  domainPattern: string,
  providerId?: string | null,
  identityId?: string | null
): Promise<SiteRule> {
  return await upsertSiteRule({
    name: `Smart alias for ${domainPattern}`,
    enabled: true,
    domainPattern,
    providerId: providerId || null,
    identityId: identityId || null,
  });
}

export { hostMatchesPattern };
