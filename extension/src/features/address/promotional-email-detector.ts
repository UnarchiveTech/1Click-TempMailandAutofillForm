/**
 * Promotional / Marketing Email Detection and 24h Auto-Purge Utilities.
 *
 * Detects promotional/marketing emails based on subject keywords, sender indicators,
 * and unsubscribe headers while strictly protecting OTP and transactional verification codes.
 */

import { browser } from 'wxt/browser';
import { isUnconditionalScheduledCleanup } from '@/features/intelligence/rule-validation.js';
import {
  FEATURE_MODE_KEY,
  hasFeature,
  parseFeatureMode,
} from '@/features/settings/feature-mode.js';
import { isEmailStarred } from '@/utils/email/email-star-key.js';
import { senderAddress } from '@/utils/email/sender-address.js';
import { log } from '@/utils/logger.js';
import { withLock } from '@/utils/mutex.js';
import { parseStringList } from '@/utils/storage/rmw.js';
import {
  getEmailMaps,
  getRawAddresses,
  getStoredEmailsMap,
  resolveBagKey,
  setLogicalEmailMapsUnlockedForLockedCaller,
} from '@/utils/storage/storage-keys.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import type { Email } from '@/utils/types.js';

export const NOT_SPAM_SENDERS_KEY = 'automationNotSpamSenders_v1';
const MAX_NOT_SPAM_SENDERS = 500;

export function readNotSpamSenders(raw: unknown): Set<string> {
  return new Set(
    Array.isArray(raw)
      ? raw
          .slice(-MAX_NOT_SPAM_SENDERS)
          .filter(
            (value): value is string =>
              typeof value === 'string' && value === senderAddress(value) && !!value
          )
      : []
  );
}

export async function setSenderNotSpam(
  address: string,
  emailId: string,
  protect: boolean
): Promise<boolean> {
  return withLock('emails_storage_lock', async () => {
    const { storedEmails, archivedEmails } = await getEmailMaps();
    const inbox = address.trim();
    const message = [
      ...(storedEmails[resolveBagKey(storedEmails, inbox)] ?? []),
      ...(archivedEmails[resolveBagKey(archivedEmails, inbox)] ?? []),
    ].find(({ id }) => String(id) === emailId);
    const sender = senderAddress(message?.from);
    if (!sender) return false;
    const allowed = readNotSpamSenders(
      (await browser.storage.local.get(NOT_SPAM_SENDERS_KEY))[NOT_SPAM_SENDERS_KEY]
    );
    if (protect) allowed.add(sender);
    else allowed.delete(sender);
    await writeWithRetry({ [NOT_SPAM_SENDERS_KEY]: [...allowed].slice(-MAX_NOT_SPAM_SENDERS) });
    return true;
  });
}

const PROMO_KEYWORDS = [
  'discount',
  'discounts',
  'promo',
  'promos',
  'promotional',
  'coupons',
  'vouchers',
  'special offer',
  'exclusive offer',
  'sale',
  'off your',
  'coupon',
  'voucher',
  'black friday',
  'cyber monday',
  'weekend deal',
  'limited time',
  'newsletter',
  'weekly update',
  'monthly update',
  'digest',
  'free trial',
  'save up to',
  '% off',
];

/**
 * Whole words only: "sale" must not match "Salesforce" or "wholesale".
 * The boundaries are written once: repeating `\p{L}` for every keyword made this
 * the slowest part of each background worker start.
 */
const startsWithLetter = (keyword: string) => /^[a-z]/.test(keyword);
const PROMO_SUBJECT_PATTERN = new RegExp(
  `(?:(?<![\\p{L}\\p{N}])(?:${PROMO_KEYWORDS.filter(startsWithLetter).join('|')})|${PROMO_KEYWORDS.filter((keyword) => !startsWithLetter(keyword)).join('|')})(?![\\p{L}\\p{N}])`,
  'u'
);

// `list-unsubscribe` is deliberately absent: it contains `unsubscribe`, so one
// footer would count as two independent signals.
const PROMO_BODY_SIGNALS = [
  'unsubscribe',
  'opt out',
  'opt-out',
  'view in browser',
  'email preferences',
  'manage your preferences',
  'marketing communications',
  'special offer',
  'promo code',
  'coupon code',
  'discount code',
];

const OTP_SECURITY_SUBJECTS = [
  'verification code',
  'verify your',
  'verification token',
  'security code',
  'login code',
  'password reset',
  'reset your password',
  'confirm your',
  'one-time password',
  'otp',
  '2fa',
  'mfa',
  'auth code',
  'passcode',
  'magic link',
];

export function isPromotionalEmail(email: Email): boolean {
  if (!email) return false;

  // Never classify emails with OTP or auth codes as promotional
  if (email.otp && typeof email.otp === 'string' && email.otp.trim().length > 0) {
    return false;
  }

  const subject = (email.subject || '').toLowerCase();
  const body = (email.body || email.body_plain || email.body_html || '').toLowerCase();
  const sender = (email.from || email.from_name || '').toLowerCase();

  // Protect transactional & security emails
  for (const s of OTP_SECURITY_SUBJECTS) {
    if (subject.includes(s)) return false;
  }

  // Check subject keywords
  if (PROMO_SUBJECT_PATTERN.test(subject)) return true;

  // Check sender keywords (e.g. newsletter@, marketing@, promo@, offers@, deals@)
  if (
    /^(newsletter|marketing|promo|promotions|offers|deals|news|updates|digest)@/i.test(sender) ||
    /@(marketing|promo|newsletters|news|updates|mailings)\./i.test(sender)
  ) {
    return true;
  }

  // Check body signals: require MULTIPLE marketing signals. A lone
  // unsubscribe / preferences footer is mandated by CAN-SPAM/GDPR in nearly
  // every automated email (order confirmations, GitHub PR notifications,
  // Stripe invoices, Jira updates, AWS alerts), so a single such signal would
  // misclassify critical transactional mail as promotional and - with
  // autoDeletePromo24h enabled - permanently purge it after 24 hours.
  let bodyMatches = 0;
  for (const sig of PROMO_BODY_SIGNALS) {
    if (body.includes(sig)) {
      bodyMatches++;
    }
  }

  return bodyMatches >= 2;
}

/**
 * Mail the user (or the app on their behalf) chose to keep, plus one-click
 * sign-in mail. No promotional sweep may remove it, however it is classified.
 */
export function isProtectedFromPromoPurge(
  email: Email,
  stars: ReadonlySet<string>,
  mailboxAddress: string
): boolean {
  return Boolean(
    email.local_archived ||
    email.local_only ||
    email.hasMagicLink ||
    email.magicLinks?.length ||
    // Bare ids are legacy stars; keep them on the side of not deleting.
    stars.has(email.id) ||
    isEmailStarred(stars as Set<string>, email.id, mailboxAddress)
  );
}

export function isEmailOlderThan24Hours(
  email: Email | null | undefined,
  now: number = Date.now()
): boolean {
  if (!email) return false;
  let timestamp = 0;
  if (typeof email.received_at === 'number') {
    timestamp = email.received_at > 1e11 ? email.received_at : email.received_at * 1000;
  } else if (typeof email.stored_at === 'number') {
    timestamp = email.stored_at;
  }

  if (!timestamp || Number.isNaN(timestamp)) return false;
  return now - timestamp > 24 * 60 * 60 * 1000;
}

/**
 * Sweeps stored emails across all active addresses and moves promotional emails older than 24h
 * to the Bin if the `autoDeletePromo24h` automation rule is enabled. Bin retention removes them
 * later, so a misclassified message can still be restored.
 */
export async function purgePromotionalEmailsOlderThan24Hours(
  browserExt: typeof browser = browser,
  now: number = Date.now()
): Promise<number> {
  try {
    const res = (await browserExt.storage.local.get(['automationRules', FEATURE_MODE_KEY])) as {
      featureMode?: unknown;
      automationRules?: { autoDeletePromo24h?: boolean };
    };
    if (
      !hasFeature(parseFeatureMode(res.featureMode), 'automation') ||
      !res.automationRules?.autoDeletePromo24h
    ) {
      return 0;
    }

    let purgedCount = 0;

    await withLock('mailbox_rules_lock', async () => {
      const { loadMailboxRules, rulePassesRecipientAllowlist } = await import('./mailbox-rules.js');
      const rules = (await loadMailboxRules(true)).filter(
        (rule) =>
          rule.enabled && rule.scheduledPromoCleanup && isUnconditionalScheduledCleanup(rule)
      );
      const customRetention = new Set<string>();
      if (rules.length) {
        const addresses = await getRawAddresses();
        for (const rule of rules) {
          const inbox = addresses.find(
            ({ id, accountStatus }) =>
              id === rule.schedule?.addressId && accountStatus !== 'deleted'
          );
          if (inbox && rulePassesRecipientAllowlist(rule, inbox.address))
            customRetention.add(inbox.address.toLowerCase());
        }
      }
      await withLock('emails_storage_lock', async () => {
        // All 3.0 runtime paths use the stable address-ID storage adapter.
        const storedEmails = await getStoredEmailsMap();
        const stored = await browserExt.storage.local.get([NOT_SPAM_SENDERS_KEY, 'starredEmails']);
        const allowed = readNotSpamSenders(stored[NOT_SPAM_SENDERS_KEY]);
        const stars = new Set(parseStringList(stored.starredEmails));

        let modified = false;
        for (const [address, emails] of Object.entries(storedEmails)) {
          if (!Array.isArray(emails) || customRetention.has(address.toLowerCase())) continue;
          storedEmails[address] = emails.map((email) => {
            if (
              email.local_deleted ||
              isProtectedFromPromoPurge(email, stars, address) ||
              !isEmailOlderThan24Hours(email, now) ||
              allowed.has(senderAddress(email.from)) ||
              !isPromotionalEmail(email)
            )
              return email;
            purgedCount++;
            modified = true;
            const binned = {
              ...email,
              local_deleted: true,
              local_deleted_at: now,
              local_deleted_reason: 'automation' as const,
            };
            delete binned.local_bin_retention_started_at;
            return binned;
          });
        }

        if (modified) {
          const { archivedEmails } = await getEmailMaps();
          await setLogicalEmailMapsUnlockedForLockedCaller(storedEmails, archivedEmails);
          log(`Moved ${purgedCount} promotional emails older than 24h to the Bin`);
        }
      });
    });

    return purgedCount;
  } catch {
    /* non-blocking background sweep error */
    return 0;
  }
}
