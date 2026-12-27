import { addressTagsList } from '@/utils/address/address-tags.js';
import { emailLabelKeyForEmail } from '@/utils/email/email-label-key.js';
import { isRealOtp } from '@/utils/otp/otp-code.js';
import type { Address, Email } from '@/utils/types.js';

export const MESSAGE_FACT_LABEL_KEYS = {
  unread: 'inbox.filterUnread',
  otp: 'automation.ruleTypeOtp',
  expiring: 'listRefinements.expiringSoon',
  promo: 'inbox.couponLabel',
  deal: 'inbox.dealLabel',
  newsletter: 'inbox.newsletterLabel',
  attachment: 'inbox.filterHasAttachment',
  firstContact: 'automation.firstContact',
  reminder: 'automation.factReminder',
  archived: 'automation.factArchived',
  deleted: 'automation.factDeleted',
  starred: 'automation.factStarred',
} as const;

export type MessageFact = keyof typeof MESSAGE_FACT_LABEL_KEYS;
export const MESSAGE_FACTS = Object.keys(MESSAGE_FACT_LABEL_KEYS) as MessageFact[];
export const messageFactFilterId = (fact: MessageFact) => `\0fact:${fact}`;
export const messageFactForFilter = (id: string) =>
  MESSAGE_FACTS.find((fact) => messageFactFilterId(fact) === id);

export type RuleMessage = Email & {
  ruleLabels?: string[];
  ruleStarred?: boolean;
  ruleWorkspaceStatus?: import('@/features/automation/fields.js').WorkspaceChangeStatus;
  ruleEventChanges?: import('@/features/automation/fields.js').MailEventChanges;
  ruleEventAt?: number;
  ruleVerificationStatuses?: import('@/features/automation/fields.js').VerificationStatus[];
  ruleVerificationSite?: string;
  ruleVerificationFormType?: import('@/features/automation/fields.js').FormPageType;
  ruleDuplicate?: boolean;
  ruleSenderNotSpam?: boolean;
  recordedSenderMatches?: (ruleId: string, revision: number, minutes: number) => number;
  ruleSenderCount?: (
    minutes: number,
    filter?: import('@/features/automation/mailbox-history.js').SenderDeliveryFilter
  ) => number;
};

export function emailHasFact(
  email: RuleMessage,
  fact: MessageFact,
  now = Date.now(),
  firstContact?: boolean
): boolean {
  switch (fact) {
    case 'unread':
      return email.unread === true;
    case 'otp':
      return isRealOtp(email.otp) || email.isOtp === true;
    case 'expiring':
      return (
        typeof email.messageExpiresAt === 'number' &&
        email.messageExpiresAt > now &&
        email.messageExpiresAt - now <= 30 * 60_000
      );
    case 'promo':
      return Boolean(email.couponCode || email.couponCodes?.length);
    case 'deal':
      return email.isDeal === true;
    case 'newsletter':
      return email.isNewsletter === true;
    case 'attachment':
      return Boolean(email.hasAttachment || email.attachments?.length);
    case 'reminder':
      return email.isReminder === true;
    case 'archived':
      return email.local_archived === true || Boolean(email.archived_at);
    case 'starred':
      return email.ruleStarred === true;
    case 'deleted':
      return email.local_deleted === true;
    case 'firstContact':
      return firstContact === true;
  }
}

export function virtualLabelsForAddress(address?: Address | null): Map<string, string> {
  const labels = new Map<string, string>();
  for (const { name, color } of addressTagsList(address)) labels.set(`@${name}`, color);
  return labels;
}

/** Address tags are available to rule conditions alongside stored labels. */
export function mailboxRuleLabels(labels: string[], address?: Address): string[] {
  const tags = address && virtualLabelsForAddress(address);
  return tags?.size ? [...new Set([...labels, ...tags.keys()])] : labels;
}

export function virtualLabelsByInbox(addresses: readonly Address[]) {
  const labels = new Map<string, Map<string, string>>();
  for (const address of addresses) {
    const inherited = virtualLabelsForAddress(address);
    if (inherited.size) labels.set(address.address.trim().toLowerCase(), inherited);
  }
  return labels;
}

export function visibleEmailLabels(
  email: Email,
  fallbackInbox: string | undefined,
  stored: Readonly<Record<string, string[]>>,
  inherited?: ReadonlyMap<string, ReadonlyMap<string, string>>
): string[] {
  const manual = stored[emailLabelKeyForEmail(email, fallbackInbox)] ?? [];
  const inbox = (email.original_inbox || fallbackInbox || '').trim().toLowerCase();
  const tags = inherited?.get(inbox);
  return tags ? [...new Set([...manual, ...tags.keys()])] : manual;
}
