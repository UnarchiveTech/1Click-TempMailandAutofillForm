import { expect, test } from 'bun:test';
import {
  emailListSenderName,
  emailListSubject,
  emailSubjectText,
} from '@/utils/email/mail-subject.js';
import { emailWebsiteName, websiteNameMatches } from '@/utils/email/website-name.js';
import type { Email } from '@/utils/types.js';

test('delivery mail labels resolve to the corroborating sender brand', () => {
  expect(websiteNameMatches('redditmail.com', 'Reddit')).toBe(true);
  expect(websiteNameMatches('redditmail.com', 'Unrelated')).toBe(false);
  expect(emailWebsiteName('redditmail.com', 'Reddit')).toBe('Reddit');
  expect(emailWebsiteName('redditmail.com')).toBe('Reddit');
  expect(emailWebsiteName('mail-abc.com')).toBe('Abc');
  expect(emailWebsiteName('mailchimp.com')).toBe('Mailchimp');
  expect(emailWebsiteName('gmail.com', 'Google')).toBe('Gmail');
  expect(
    emailListSubject({ from: 'notify@redditmail.com', subject: 'You got a reply' } as Email)
  ).toBe('[Reddit] You got a reply');
});

test('separate sender rows reuse brand evidence without changing the original subject', () => {
  const mail = { from: 'notify@redditmail.com', subject: 'You got a reply' } as Email;
  expect(emailListSenderName(mail)).toBe('Reddit');
  expect(emailSubjectText(mail)).toBe('You got a reply');
  expect(emailListSenderName(mail)).toBe('Reddit');
  mail.from = 'Sam <sam@gmail.com>';
  expect(emailListSenderName(mail)).toBe('Sam');
  mail.from_name = '王小明';
  expect(emailListSenderName(mail)).toBe('王小明');
  mail.subject = '';
  expect(emailListSenderName(mail)).toBe('王小明');
  expect(emailSubjectText(mail)).toBe('');
});
