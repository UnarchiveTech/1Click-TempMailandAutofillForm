import { describe, expect, test } from 'bun:test';
import { extractMagicLinks } from '@/entrypoints/background/parsing/magic-link.js';
import { extractOTP } from '@/entrypoints/background/parsing/otp.js';
import { emailBodyPreview, emailHoverPreview } from '@/utils/email/body-preview.js';
import { cleanEmailDisplayText } from '@/utils/email/message-display-text.js';
import {
  emailWebsiteName,
  websiteNameFromHtml,
  websiteNameMatches,
} from '@/utils/email/website-name.js';
import {
  assessOtpEvidence,
  classifyEmailCodes,
  senderMailSignals,
} from '@/utils/otp/email-code-evidence.js';
import type { Email } from '@/utils/types.js';

describe('complete OTPs and non-code numbers', () => {
  test('six-digit candidates win among equally supported numeric codes, without truncating longer codes', () => {
    expect(extractOTP('', 'Code: 3456. Your verification code: 123456.')).toBe('123456');
    expect(extractOTP('', 'Your code: AB12CD. Your verification code: 123456.')).toBe('123456');
    expect(extractOTP('', '<p>Your code</p><div>3456</div><div>123456</div>')).toBe('123456');
    for (const code of ['123456', '1234567', '12345678', '1234'])
      expect(extractOTP('', `Your verification code: ${code}`)).toBe(code);
    expect(assessOtpEvidence('', 'Your verification code: 123456', '3456')).toBe('rejected');
    expect(assessOtpEvidence('', 'Your verification code: 12 3456', '3456')).toBe('rejected');
    expect(extractOTP('', 'Your verification code: 12 3456')).toBe('123456');
    expect(extractOTP('', 'Your verification code: 123456789')).toBeNull();
  });
  for (const prose of [
    '170-Year',
    '170-Year anniversary',
    '170 years',
    'Code reference: 170-Year warranty',
    'Your account: 24 horas',
    'Valid for 18 months',
    'Your parcel weighs 170 kg',
    'Your meeting: 21:56',
    'On 22 October 2026',
  ]) {
    test(`ordinary number is not a code: ${prose}`, () => {
      expect(extractOTP('Information', prose, undefined, 'auth@example.com')).toBeNull();
    });
  }
  test('sender hints support an isolated six-digit candidate but never exclude generic senders', () => {
    expect(
      classifyEmailCodes('', '<div>482901</div>', '482901', undefined, 'account@example.com').otp
    ).toBe('482901');
    expect(
      classifyEmailCodes(
        '',
        'Your verification code: 482901',
        '482901',
        undefined,
        'no-reply@example.com'
      ).otp
    ).toBe('482901');
    expect(
      classifyEmailCodes('', 'Call +44 1234567890', '345678', undefined, 'verify@example.com').otp
    ).toBeNull();
    expect(
      classifyEmailCodes('', 'Warranty 170-Year', '170Year', undefined, 'auth@example.com')
        .otpCandidate
    ).toBeNull();
  });
});

test('newsletters use sender local-part tokens, never body or subject keywords', () => {
  for (const from of [
    'newsletter@abc.com',
    'newsletters@abc.com',
    'Brand News <newsletter+weekly@abc.com>',
  ])
    expect(classifyEmailCodes('', '', null, undefined, from).isNewsletter).toBe(true);
  for (const from of [
    'news@abc.com',
    'Brand News <news+weekly@abc.com>',
    'newsroom@abc.com',
    'mynews@abc.com',
    'user@newsletter.com',
    'news@invalid',
    'news',
  ])
    expect(
      classifyEmailCodes('Newsletter news', 'Read the newsletter', null, undefined, from)
        .isNewsletter
    ).toBe(false);
  expect(senderMailSignals('verification@abc.com').authentication).toBe(true);
  expect(senderMailSignals('notauth@abc.com').authentication).toBe(false);
});

test('authentication sender improves an existing matching link signal without inventing one', () => {
  const html =
    '<a href="https://example.com/verify?token=abcd12345678901234567890">Confirm email</a>';
  const generic = extractMagicLinks('', html, '', undefined, 'no-reply@example.com');
  const auth = extractMagicLinks('', html, '', undefined, 'verification@example.com');
  expect(auth[0].score).toBe(generic[0].score + 1);
  expect(
    extractMagicLinks(
      '',
      '<a href="https://example.com/article">Article</a>',
      '',
      undefined,
      'auth@example.com'
    )
  ).toEqual([]);
  expect(
    extractMagicLinks(
      '',
      '<a href="https://example.com/unsubscribe?token=abcd12345678901234567890">Verify</a>',
      '',
      undefined,
      'auth@example.com'
    )
  ).toEqual([]);
});

test('subjects and both preview surfaces are decoded, inert and MIME-aware', () => {
  expect(cleanEmailDisplayText('&lt;b&gt;Don&#39;t pay &euro;99&lt;/b&gt;')).toBe("Don't pay €99");
  expect(cleanEmailDisplayText('<style>p{color:red}</style><p>Hello &amp; goodbye</p>')).toBe(
    'Hello & goodbye'
  );
  const message = {
    body_plain: '<b>Provider HTML</b> &euro;1',
    raw_source:
      'Content-Type: text/html; charset=utf-8\nContent-Transfer-Encoding: quoted-printable\n\n<p>Real =E2=82=AC99 &amp; readable</p>',
  } as Email;
  expect(emailBodyPreview(message)).toBe('Real €99 & readable');
  expect(emailHoverPreview(message)).toBe('Real €99 & readable');
  message.raw_source = undefined;
  expect(emailBodyPreview(message)).toBe('Provider HTML €1');
  expect(
    emailBodyPreview({
      body_html: '<p>Clean &amp; readable</p>',
      body: 'Clean & readable',
      decodedTextFields: ['body'],
    } as Email)
  ).toBe('Clean & readable');
});

test('website names require domain evidence, with initials supported and no invented brand', () => {
  expect(websiteNameFromHtml('digitalpat.org', '<title>Digital Pat — Home</title>')).toBe(
    'Digital Pat'
  );
  expect(websiteNameMatches('nytimes.org', 'New York Times')).toBe(true);
  expect(
    websiteNameFromHtml('nytimes.org', '<meta content="New York Times" property="og:site_name">')
  ).toBe('New York Times');
  expect(websiteNameFromHtml('digitalpat.org', '<title>Unrelated Brand</title>')).toBeNull();
  expect(emailWebsiteName('digitalpat.org', 'Digital Pat')).toBe('Digital Pat');
  expect(emailWebsiteName('nytimes.org', '', '<h1>New York Times</h1>')).toBe('New York Times');
  expect(
    emailWebsiteName(
      'nytimes.org',
      '',
      'New York Times sent your verification code.',
      'Your New York Times code'
    )
  ).toBe('New York Times');
  expect(
    emailWebsiteName('nytimes.org', '', 'A single mention of New York Times.', 'Other news')
  ).toBe('Nytimes');
  expect(
    websiteNameFromHtml(
      'digitalpat.org',
      '<!-- <meta property="og:site_name" content="Digital Pat"> --><title>Unrelated</title>'
    )
  ).toBeNull();
  expect(emailWebsiteName('digitalpat.org', 'Free Rewards', 'Welcome to an unrelated site')).toBe(
    'Digitalpat'
  );
});

test('caseless-script prose corroborates a name when the label carries that script', () => {
  const subject = '【ニジエ通信 第600回】ニジエ創設者からのお知らせ';
  const body = 'ニジエ創設者より、ニジエに登録されたみなさまへ。';
  // "ジ" normalises to "シ" for comparison, so the corroborated phrase ("ニシエ")
  // differs from the formatted label ("ニジエ") - that is what proves the name came
  // from the subject + body rather than from the domain fallback.
  expect(emailWebsiteName('ニジエ.jp', '', 'ニシエの説明です。', 'ニシエについて')).toBe('ニシエ');
  // Corroboration still needs both fields: body alone falls through to the label.
  expect(emailWebsiteName('ニジエ.jp', '', 'ニシエの説明です。', '別のお知らせ')).toBe('ニジエ');
  // A caseless run always leaves a non-ASCII letter, an ASCII label is ASCII, so
  // the pass cannot invent a name for the real nijie.info mail or for a lookalike.
  expect(emailWebsiteName('nijie.info', '', body, subject)).toBe('Nijie');
  expect(
    emailWebsiteName('paypa1-support.top', '', 'ペイパルのご案内です。', 'ペイパルについて')
  ).toBe('Paypa1 Support');
});
