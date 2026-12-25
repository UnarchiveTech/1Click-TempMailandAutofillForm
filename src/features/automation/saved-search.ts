import { browser } from 'wxt/browser';
import { type EmailFilterOptions, filterEmails } from '@/features/address/email-filters.js';
import { emailLabelKeyForEmail } from '@/utils/email/email-label-key.js';
import { virtualLabelsByInbox } from '@/utils/email/virtual-email-labels.js';
import { parseSearchShortcuts } from '@/utils/search/search-shortcuts.js';
import type { Address, Email } from '@/utils/types.js';

export const AUTOMATION_SEARCH_PARAM = 'automationSearch';

export async function loadAutomationSearches(): Promise<
  { id: string; name: string; options: EmailFilterOptions }[]
> {
  const { savedSearchFilters } = await browser.storage.local.get(['savedSearchFilters']);
  if (!Array.isArray(savedSearchFilters)) return [];
  return savedSearchFilters.flatMap((value) => {
    if (
      !value ||
      typeof value.id !== 'string' ||
      typeof value.name !== 'string' ||
      typeof value.searchQuery !== 'string'
    )
      return [];
    const parsed = parseSearchShortcuts(value.searchQuery);
    const string = (key: string, fallback = '') =>
      typeof value[key] === 'string' ? value[key] : fallback;
    return [
      {
        id: value.id,
        name: value.name,
        options: {
          searchQuery: parsed.searchQuery,
          otpOnly: value.hasOTP === true,
          hasAttachment: value.hasAttachment === true,
          unreadOnly: typeof value.unreadOnly === 'boolean' ? value.unreadOnly : parsed.unreadOnly,
          senderDomain: string('senderDomain'),
          senderEmail: string('senderEmail') || parsed.senderEmail,
          recipient: string('recipient'),
          subject: string('subject'),
          notSenderDomain: string('notSenderDomain'),
          notSenderEmail: string('notSenderEmail'),
          notRecipient: string('notRecipient'),
          notSubject: string('notSubject'),
          dateFrom: string('dateFrom'),
          dateTo: string('dateTo'),
          selectedSenders: Array.isArray(value.selectedSenders)
            ? value.selectedSenders.filter(
                (item: unknown): item is string => typeof item === 'string'
              )
            : [],
        },
      },
    ];
  });
}

export function matchesAutomationSearch(
  message: Email,
  address: string,
  unread: boolean,
  labels: string[],
  options: EmailFilterOptions,
  inbox?: Address
): boolean {
  return (
    filterEmails([{ ...message, unread }], {
      ...options,
      defaultRecipient: address,
      emailLabelsById: { [emailLabelKeyForEmail(message, address)]: labels },
      virtualLabelsByInbox: inbox ? virtualLabelsByInbox([inbox]) : undefined,
    }).length !== 0
  );
}
