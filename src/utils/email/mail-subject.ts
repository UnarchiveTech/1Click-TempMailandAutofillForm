import { getDomainName } from '@/utils/security/root-domain.js';
import type { Email } from '@/utils/types.js';
import { cleanEmailDisplayText } from './message-display-text.js';
import { decodeMimeHeader, readMimeHeader } from './mime-text.js';
import { isPersonalEmailDomain } from './personal-email-domains.js';
import { senderAddress } from './sender-address.js';
import { emailWebsiteName } from './website-name.js';

/** Original subject text, without UI-only brand prefixes or encoded MIME words. */
export function emailSubjectText(mail: Email): string {
  const rawSubject = readMimeHeader(mail.raw_source, 'subject');
  return cleanEmailDisplayText(
    decodeMimeHeader(rawSubject ?? mail.subject ?? ''),
    rawSubject === undefined && mail.decodedTextFields?.includes('subject')
  );
}

// Entries die with their message; source identity checks invalidate in-place edits.
const listSubjects = new WeakMap<Email, { inputs: unknown[]; text: string; brand: string }>();

/** Local, domain-checked brand hint only. Reading a list never fetches a website. */
export function emailListSubject(mail: Email): string {
  const inputs = [
    mail.subject,
    mail.raw_source,
    mail.from,
    mail.from_name,
    mail.body_html,
    mail.body,
    mail.decodedTextFields?.includes('subject'),
  ];
  const cached = listSubjects.get(mail);
  if (cached && inputs.every((value, i) => value === cached.inputs[i])) return cached.text;
  const subject = emailSubjectText(mail);
  const domain = senderAddress(mail.from).split('@')[1];
  let text = subject;
  let brand =
    cleanEmailDisplayText(decodeMimeHeader(mail.from_name || '')) || senderAddress(mail.from);
  if (domain) {
    const personal = isPersonalEmailDomain(domain);
    // A consumer mailbox identifies its sender, not the company hosting mail.
    // Some providers embed the display name in From instead of from_name.
    const headerName = mail.from?.match(/^\s*(.*?)\s*<[^<>]+>\s*$/)?.[1] || '';
    const senderName = cleanEmailDisplayText(decodeMimeHeader(mail.from_name || headerName))
      .replace(/^"(.*)"$/s, '$1')
      .trim();
    brand = personal
      ? senderName || senderAddress(mail.from)
      : emailWebsiteName(
          domain,
          decodeMimeHeader(mail.from_name || ''),
          mail.body_html || mail.body,
          subject
        );
    const fold = (value: string) =>
      value
        .normalize('NFKC')
        .toLocaleLowerCase('en')
        .replace(/[\s._-]+/gu, ' ')
        .trim();
    const title = fold(subject);
    const mentioned = (personal ? [brand] : [brand, getDomainName(domain)]).some((name) => {
      const normalized = fold(name);
      if (!normalized) return false;
      const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Caseless scripts commonly omit word separators; cased names must not
      // match inside unrelated words (e.g. “Art” inside “party”).
      const cased = /[\p{Ll}\p{Lu}\p{Lt}]/u.test(name);
      return new RegExp(
        cased ? `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])` : escaped,
        'u'
      ).test(title);
    });
    if (brand && subject && !mentioned) text = `[${brand}] ${subject}`;
  }
  listSubjects.set(mail, { inputs, text, brand });
  return text;
}

/** Same memoized sender/brand evidence as list subjects, displayed on its own row. */
export function emailListSenderName(mail: Email): string {
  emailListSubject(mail);
  return listSubjects.get(mail)?.brand || '';
}
