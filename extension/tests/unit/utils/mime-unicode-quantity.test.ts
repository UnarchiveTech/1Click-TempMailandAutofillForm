import { describe, expect, test } from 'bun:test';
import { extractOTP } from '@/entrypoints/background/parsing/otp.js';
import { emailBodyPreview } from '@/utils/email/body-preview.js';
import { emailExportFilename } from '@/utils/email/export-filename.js';
import { emailListSubject, emailSubjectText } from '@/utils/email/mail-subject.js';
import {
  extractHtmlPartFromRawSource,
  extractPlainTextPartFromRawSource,
} from '@/utils/email/mime-html.js';
import { decodeMimeHeader, decodeMimeText, readMimeHeader } from '@/utils/email/mime-text.js';
import { isPersonalEmailDomain } from '@/utils/email/personal-email-domains.js';
import { assessOtpEvidence, classifyEmailCodes } from '@/utils/otp/email-code-evidence.js';
import type { Email } from '@/utils/types.js';

const japanese = '\x1b$BF|K\\8l\x1b(B';
const isoRaw = `Subject: =?ISO-2022-JP?B?${btoa(japanese)}?=\r\nContent-Type: text/plain; charset=ISO-2022-JP\r\nContent-Transfer-Encoding: 7bit\r\n\r\n${japanese}`;
const makeMail = (overrides: Partial<Email> = {}) =>
  ({
    id: 'unicode',
    subject: 'Offer',
    from: 'shop@flipkart.com',
    received_at: 1,
    ...overrides,
  }) as Email;

describe('personal mailbox subject prefixes', () => {
  for (const domain of [
    'gmail.com',
    'outlook.com',
    'hotmail.co.uk',
    'yahoo.co.jp',
    'icloud.com',
    'pm.me',
    'tuta.com',
    'gmx.de',
    'qq.com',
    'naver.com',
    'comcast.net',
    'fastmail.fm',
  ]) {
    test(`uses the sender rather than the hosting company at ${domain}`, () => {
      expect(
        emailListSubject(
          makeMail({ from: `person@${domain}`, from_name: 'Mary Smith', subject: 'Lunch tomorrow' })
        )
      ).toBe('[Mary Smith] Lunch tomorrow');
    });
  }
  test('normalizes exact domains but does not classify custom or lookalike domains', () => {
    expect(isPersonalEmailDomain(' GMAIL.COM ')).toBe(true);
    for (const domain of ['company.com', 'notgmail.com', 'gmail.com.evil.test', 'alerts.gmail.com'])
      expect(isPersonalEmailDomain(domain)).toBe(false);
  });
  test('decodes display-name From headers and never invents a missing sender name', () => {
    expect(
      emailListSubject(
        makeMail({ from: '"=?UTF-8?Q?Mar=C3=ADa?=" <person@gmail.com>', subject: 'Hello' })
      )
    ).toBe('[María] Hello');
    expect(emailListSubject(makeMail({ from: 'person@gmail.com', subject: 'Hello' }))).toBe(
      '[person@gmail.com] Hello'
    );
    expect(
      emailListSubject(
        makeMail({ from: 'person@gmail.com', from_name: 'Mary', subject: 'Mary: Hello' })
      )
    ).toBe('Mary: Hello');
    expect(
      emailListSubject(
        makeMail({ from: 'person@gmail.com', from_name: 'Mary', subject: 'Gmail invite' })
      )
    ).toBe('[Mary] Gmail invite');
  });
});

describe('MIME Unicode preservation', () => {
  test('ISO-2022-JP 7bit plain text and B header words decode as Japanese', () => {
    expect(extractPlainTextPartFromRawSource(isoRaw)).toBe('日本語');
    expect(extractHtmlPartFromRawSource(isoRaw)).toBeNull();
    expect(emailSubjectText(makeMail({ raw_source: isoRaw }))).toBe('日本語');
    expect(emailBodyPreview(makeMail({ raw_source: isoRaw, body: japanese }))).toBe('日本語');
    expect(decodeMimeText(japanese, 'Content-Type: text/html; charset=ISO-2022-JP')).toBe('日本語');
  });
  for (const value of ['🤯☕', '中文 日本語 한국어', '👩🏽‍💻 👨‍👩‍👧‍👦', '€ £ café']) {
    test(`UTF-8 body and B/Q headers preserve ${value}`, () => {
      const bytes = new TextEncoder().encode(value);
      const base64 = btoa(String.fromCharCode(...bytes));
      const qp = Array.from(bytes, (byte) => `=${byte.toString(16).padStart(2, '0')}`).join('');
      expect(decodeMimeHeader(`=?UTF-8?B?${base64}?=`)).toBe(value);
      expect(decodeMimeHeader(`=?UTF-8?Q?${qp}?=`)).toBe(value);
      expect(
        decodeMimeText(
          value,
          'Content-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit'
        )
      ).toBe(value);
      expect(
        extractPlainTextPartFromRawSource(
          `Content-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${base64}`
        )
      ).toBe(value);
      expect(
        extractHtmlPartFromRawSource(`Content-Type: text/html; charset=utf-8\n\n<p>${value}</p>`)
      ).toBe(`<p>${value}</p>`);
    });
  }
  test('folded adjacent words join, malformed encodings survive, body cannot spoof a header', () => {
    expect(decodeMimeHeader('=?UTF-8?Q?Hello_?=\r\n =?UTF-8?Q?world?=')).toBe('Hello world');
    expect(decodeMimeHeader('=?unknown?B?%%%?=')).toBe('=?unknown?B?%%%?=');
    expect(readMimeHeader('Subject: safe\n continued\n\nSubject: body', 'subject')).toBe(
      'safe continued'
    );
    expect(readMimeHeader('From: x\n\nSubject: body', 'subject')).toBeUndefined();
    expect(extractPlainTextPartFromRawSource('Subject: test\n\nPlain default')).toBe(
      'Plain default'
    );
  });
  test('multipart plain traversal skips attachments and decodes the inline part', () => {
    const raw = `Content-Type: multipart/mixed; boundary=x\n\n--x\nContent-Type: text/plain\nContent-Disposition: attachment\n\nWrong\n--x\nContent-Type: text/plain; charset=iso-2022-jp\n\n${japanese}\n--x--`;
    expect(extractPlainTextPartFromRawSource(raw)).toBe('日本語');
  });
});

describe('quantities and linked prose are not secrets', () => {
  for (const [subject, body, code] of [
    ['Flash Sale! 36 CANS. £22.99', '<p>36 CANS. £22.99. JUST 64P EACH!</p>', '36CANS'],
    [
      'The Worm With 100 Butts',
      '<a href="https://example.com/story">The Worm With 100 Butts</a><p>A worm with 100 butts. The last page has a QR code.</p>',
      '100butts',
    ],
    ['Offer', '<p>20 BOTTLES 50% off</p>', '20BOTTLES'],
    ['Offer', '<div>36CANS €22.99</div>', '36CANS'],
    ['Offer', '<td>36CANS 50% off</td>', '36CANS'],
    ['Offer', '<p>ABC123 £22.99</p>', 'ABC123'],
    ['Offer', '<p>123456 50% off</p>', '123456'],
  ]) {
    test(`${code} is rejected even as a supplied cached/AI candidate`, () => {
      expect(assessOtpEvidence(subject, body, code)).toBe('rejected');
      expect(extractOTP(subject, body)).toBeNull();
      expect(classifyEmailCodes(subject, body, code)).toMatchObject({
        otp: null,
        otpCandidate: null,
      });
      expect(extractOTP('Your verification code: 012345', body)).toBe('012345');
    });
  }
  for (const code of ['36CANS', '100BUTTS', 'AB12CD', '012345']) {
    test(`an independent explicitly labelled ${code} stays valid`, () => {
      const body = `<p>Sale: £22.99, 36 cans.</p><p>Your verification code: ${code}</p>`;
      expect(assessOtpEvidence('', body, code)).toBe('supported');
      expect(extractOTP('', body)).toBe(code);
    });
  }
});

describe('subject display and export names', () => {
  test('list prefix reuses the website helper without changing the original subject', () => {
    const mail = makeMail({ subject: 'You got 50% off 🤯', from_name: 'Flipkart' });
    expect(emailListSubject(mail)).toBe('[Flipkart] You got 50% off 🤯');
    expect(mail.subject).toBe('You got 50% off 🤯');
    expect(emailSubjectText(mail)).toBe(mail.subject || '');
    for (const value of ['[Flipkart] Your offer', 'New Flipkart discount', 'FLIPKART: news']) {
      mail.subject = value;
      expect(emailListSubject(mail)).toBe(value);
    }
    mail.from = 'news@digitalpat.org';
    mail.from_name = 'Digital Pat';
    mail.subject = 'A new offer';
    expect(emailListSubject(mail)).toBe('[Digital Pat] A new offer');
    mail.subject = 'Digitalpat offer';
    expect(emailListSubject(mail)).toBe('Digitalpat offer');
  });
  test('unknown senders do not invent a brand, and lookalike prose is not a mention', () => {
    expect(emailListSubject(makeMail({ from: '', subject: 'Hello' }))).toBe('Hello');
    expect(
      emailListSubject(
        makeMail({ from: 'hello@art.com', from_name: 'Art', subject: 'Join a party' })
      )
    ).toBe('[Art] Join a party');
  });
  for (const name of ['日本語 SP', '中文 한국어', 'café Español', '🤯☕ 👩🏽‍💻']) {
    test(`export name keeps ${name}`, () => expect(emailExportFilename(name)).toBe(name));
  }
  test('export names exclude paths/controls, reserved files, and truncate by whole grapheme and bytes', () => {
    expect(emailExportFilename('../a/b:c\n')).toBe('_a_b_c_');
    expect(emailExportFilename('CON')).toBe('_CON');
    expect(emailExportFilename('...')).toBe('email');
    expect(emailExportFilename('cafe\u0301')).toBe('café');
    const emoji = '👨‍👩‍👧‍👦';
    expect(emailExportFilename(emoji.repeat(50), 'email', 55)).toBe(emoji.repeat(2));
    expect(
      new TextEncoder().encode(emailExportFilename('日本語'.repeat(100))).length
    ).toBeLessThanOrEqual(160);
  });
});
