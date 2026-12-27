import type { OrderableMailboxEffect } from '@/features/intelligence/rule-validation.js';
import { orderedMailboxEffects } from './action-order.js';

const LAYOUTS = {
  mailboxRules: {
    workspaceNote: ['workspaceNote'],
    activityText: ['activityText'],
    toastText: ['toastText', 'toastMode'],
    label: [
      'label',
      'additionalLabels',
      'labelColor',
      'labelOperation',
      'replacesLabel',
      'labelExpiryDays',
    ],
    autoArchiveDays: ['autoArchiveDays'],
    notificationMode: [
      'notificationMode',
      'notificationSound',
      'notificationGrouping',
      'silenceNotifications',
    ],
    autoCopyOtp: ['autoCopyOtp'],
    openVerificationSite: ['openVerificationSite'],
    forwardTo: ['forwardTo', 'forwardTemplate'],
    verificationCleanup: ['verificationCleanup'],
    addressTag: ['addressTag', 'addressTagOperation'],
    inboxProfile: ['inboxProfile'],
    workflowId: ['workflowId'],
    disableAfterRun: ['disableAfterRun'],
    snoozeAfterMinutes: ['snoozeAfterMinutes'],
    nextRuleId: ['nextRuleId'],
    scheduledReport: ['scheduledReport'],
    scheduledSummary: ['scheduledSummary'],
    scheduledBackup: ['scheduledBackup'],
    scheduledCleanup: ['scheduledCleanup', 'scheduledPromoCleanup'],
    scheduledBinCleanup: ['scheduledBinCleanup'],
    messageState: ['messageState'],
    readState: ['readState'],
    starred: ['starred'],
    digestMinutes: ['digestMinutes', 'digestWeekly'],
    exportFolder: ['exportFolder'],
    openSavedSearchId: ['openSavedSearchId'],
  },
  siteRules: {
    workflowId: ['workflowId', 'workflowTrigger'],
    blocklist: ['blocklist'],
    identityId: ['identityId'],
    identityOverrides: ['identityOverrides'],
    providerId: ['providerId'],
    autoArchiveDays: ['autoArchiveDays'],
    otpAutofill: ['otpAutofill'],
    autofill: ['autofill'],
    formScanning: ['formScanning'],
    notifications: ['notifications'],
    addressReuse: ['addressReuse', 'addressReuseAfterSignup'],
    manualSubmitAfterLogin: ['manualSubmitAfterLogin'],
  },
  addressTagRules: {
    workflowId: ['workflowId'],
    pollBackoffMinutes: ['pollBackoffMinutes'],
    pollSoonMinutes: ['pollSoonMinutes'],
    nickname: ['nickname'],
    addressLabel: ['addressLabel'],
    autoRenew: ['autoRenew'],
    pinned: ['pinned'],
    noteCipher: ['noteCipher'],
    reviewAction: [
      'reviewAction',
      'reviewBatch',
      'reviewProvider',
      'reviewEmptyOnly',
      'reviewDelayDays',
      'notifyOnProviderReview',
    ],
    backupEvery: ['backupEvery'],
    fleetStop: ['fleetStop'],
    tag: ['operation'],
  },
} as const satisfies Record<string, Record<string, readonly string[]>>;

export type ActionScope = keyof typeof LAYOUTS;
export type CanonicalRuleAction = {
  kind: string;
  values: Record<string, unknown>;
  guard?: unknown;
};

const MAILBOX_EFFECTS: Readonly<Record<string, OrderableMailboxEffect>> = {
  workspaceNote: 'workspaceNote',
  activityText: 'activityText',
  toastText: 'toastText',
  notificationMode: 'notification',
  label: 'label',
  addressTag: 'addressTag',
  inboxProfile: 'inboxProfile',
  autoCopyOtp: 'copy',
  openVerificationSite: 'site',
  autoArchiveDays: 'archive',
  forwardTo: 'forward',
  exportFolder: 'export',
  openSavedSearchId: 'search',
  workflowId: 'workflow',
  messageState: 'message',
  readState: 'message',
  starred: 'message',
  scheduledSummary: 'summary',
  scheduledBackup: 'backup',
  scheduledCleanup: 'cleanup',
  scheduledBinCleanup: 'binCleanup',
};

const IMMEDIATE_MAILBOX_EFFECT_ORDER = [
  'notification',
  'forward',
  'label',
  'addressTag',
  'inboxProfile',
  'site',
  'copy',
  'archive',
  'message',
  'workflow',
  'workspaceNote',
  'activityText',
  'toastText',
] as const satisfies readonly OrderableMailboxEffect[];

/** Receipt-time effects may occupy an explicit position before a local action. */
export function leadingReceiptDelivery(rule: object): ReadonlySet<'export' | 'search'> {
  const actions = ruleActionList('mailboxRules', rule);
  const result = new Set<'export' | 'search'>();
  let hasImmediateSuccessor = false;
  for (const { kind, values } of actions.reverse()) {
    if (!Object.values(values).some(Boolean)) continue;
    const effect = MAILBOX_EFFECTS[kind];
    if (hasImmediateSuccessor && (effect === 'export' || effect === 'search')) result.add(effect);
    if (IMMEDIATE_MAILBOX_EFFECT_ORDER.some((item) => item === effect))
      hasImmediateSuccessor = true;
  }
  return result;
}

const SAVED_ACTION_ORDER = Symbol('savedActionOrder');

export function preserveRuleActionOrder<T extends object>(source: object, result: T): T {
  const order = (source as { [SAVED_ACTION_ORDER]?: string[] })[SAVED_ACTION_ORDER];
  if (order) Object.defineProperty(result, SAVED_ACTION_ORDER, { value: order });
  return result;
}

function hasOwn(value: object, key: string) {
  return Object.getOwnPropertyDescriptor(value, key) !== undefined;
}

function objectRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function layout(scope: ActionScope): Record<string, readonly string[]> {
  return LAYOUTS[scope];
}

export function validRuleActionOrder(
  scope: ActionScope,
  order: unknown
): order is string[] | undefined {
  const fields = layout(scope);
  return (
    order === undefined ||
    (Array.isArray(order) &&
      order.length <= Object.keys(fields).length &&
      Array.from(order).every((kind) => typeof kind === 'string' && hasOwn(fields, kind)) &&
      new Set(order).size === order.length)
  );
}

export function orderedRuleActionOptions<T>(
  scope: ActionScope,
  order: readonly string[] | undefined,
  options: T[],
  kindOf: (option: T) => string
): T[] {
  const byKind = new Map(options.map((option) => [kindOf(option), option]));
  const ordered: T[] = [];
  for (const kind of [...(order ?? []), ...Object.keys(layout(scope))]) {
    const option = byKind.get(kind);
    if (option !== undefined) ordered.push(option);
    byKind.delete(kind);
  }
  return [...ordered, ...byKind.values()];
}

export function ruleActionList(scope: ActionScope, source: object): CanonicalRuleAction[] {
  const rule = source as Record<string, unknown>;
  const guards = objectRecord(rule.actionGuards) ? rule.actionGuards : {};
  const actions = Object.entries(layout(scope)).flatMap(([kind, fields]) => {
    const values = Object.fromEntries(
      fields.flatMap((key) => (rule[key] === undefined ? [] : [[key, rule[key]]]))
    );
    const guard = guards[kind];
    const implicitTag =
      kind === 'tag' && scope === 'addressTagRules' && typeof rule.tag === 'string';
    if (!implicitTag && !Object.keys(values).length && guard === undefined) return [];
    return [{ kind, values, ...(guard === undefined ? {} : { guard }) }];
  });
  const savedOrder = (rule as { [SAVED_ACTION_ORDER]?: string[] })[SAVED_ACTION_ORDER];
  const explicitOrder =
    scope === 'addressTagRules' && validRuleActionOrder(scope, rule.actionOrder)
      ? rule.actionOrder
      : undefined;
  if (explicitOrder || savedOrder)
    return orderedRuleActionOptions(
      scope,
      explicitOrder ?? savedOrder,
      actions,
      ({ kind }) => kind
    );
  if (scope !== 'mailboxRules') return actions;
  const immediate = rule.trigger === undefined || rule.trigger === 'mail.received';
  const scheduled = rule.trigger === 'schedule.cron';
  const inSequence = ({ kind }: CanonicalRuleAction) => {
    const effect = MAILBOX_EFFECTS[kind];
    if (!effect) return false;
    if (immediate)
      return (
        effect === 'export' ||
        effect === 'search' ||
        IMMEDIATE_MAILBOX_EFFECT_ORDER.some((kind) => kind === effect)
      );
    if (scheduled)
      return (
        effect === 'backup' ||
        effect === 'cleanup' ||
        effect === 'binCleanup' ||
        effect === 'summary'
      );
    return (
      effect === 'export' ||
      effect === 'message' ||
      effect === 'forward' ||
      (rule.trigger === 'otp.detected' && (effect === 'site' || effect === 'copy')) ||
      ((rule.trigger === 'otp.copied' || rule.trigger === 'otp.filled') && effect === 'archive') ||
      (rule.trigger === 'otp.detected' && effect === 'notification') ||
      effect === 'workspaceNote' ||
      effect === 'activityText' ||
      effect === 'toastText'
    );
  };
  const order = Array.isArray(rule.effectOrder)
    ? rule.effectOrder
    : immediate
      ? IMMEDIATE_MAILBOX_EFFECT_ORDER
      : undefined;
  if (!order) return actions;
  const ordered = orderedMailboxEffects(
    order,
    actions.filter(inSequence),
    ({ kind }) => MAILBOX_EFFECTS[kind]
  );
  let index = 0;
  return actions.map((action) => (inSequence(action) ? ordered[index++] : action));
}

export function orderedQueuedMailboxActions<T>(
  rule: object,
  actions: T[],
  kindOf: (action: T) => string
): T[] {
  const order = ruleActionList('mailboxRules', rule as Record<string, unknown>)
    .map(({ kind }) => MAILBOX_EFFECTS[kind])
    .filter((effect): effect is OrderableMailboxEffect => !!effect);
  return orderedMailboxEffects([...new Set(order)], actions, kindOf);
}

/** Writes the action values once. Invalid legacy rows stay visible to the existing validators. */
export function encodeRuleActions(scope: ActionScope, value: unknown): unknown {
  if (!objectRecord(value)) return value;
  const fields = layout(scope);
  const guards = value.actionGuards;
  if (
    guards !== undefined &&
    (!objectRecord(guards) || Object.keys(guards).some((kind) => !hasOwn(fields, kind)))
  )
    return value;
  const metadata = { ...value };
  delete metadata.actionGuards;
  for (const field of Object.values(fields).flat()) delete metadata[field];
  return { ...metadata, actions: ruleActionList(scope, value) };
}

/** A canonical row may only materialize named action fields belonging to its scope. */
export function decodeRuleActions(scope: ActionScope, value: unknown): unknown {
  if (!objectRecord(value) || !('actions' in value)) return value;
  const fields = layout(scope);
  if (!Array.isArray(value.actions) || value.actions.length > Object.keys(fields).length)
    return null;
  const rule = { ...value };
  delete rule.actions;
  delete rule.actionGuards;
  for (const field of Object.values(fields).flat()) delete rule[field];
  const guards: Record<string, unknown> = {};
  const seen = new Set<string>();
  for (const action of value.actions) {
    if (
      !objectRecord(action) ||
      typeof action.kind !== 'string' ||
      !hasOwn(fields, action.kind) ||
      seen.has(action.kind) ||
      !objectRecord(action.values) ||
      Object.keys(action.values).some((key) => !fields[action.kind as string].includes(key))
    )
      return null;
    seen.add(action.kind);
    Object.assign(rule, action.values);
    if (action.guard !== undefined) guards[action.kind] = action.guard;
  }
  if (Object.keys(guards).length) rule.actionGuards = guards;
  Object.defineProperty(rule, SAVED_ACTION_ORDER, { value: [...seen] });
  return rule;
}

export function decodeRuleCollections(value: unknown) {
  if (!objectRecord(value)) return {};
  const scopes = Object.keys(LAYOUTS) as ActionScope[];
  return Object.fromEntries(
    scopes.flatMap((scope) => {
      const items = value[scope];
      return Array.isArray(items)
        ? [[scope, items.map((item) => decodeRuleActions(scope, item))]]
        : [];
    })
  ) as Partial<Record<ActionScope, unknown[]>>;
}
