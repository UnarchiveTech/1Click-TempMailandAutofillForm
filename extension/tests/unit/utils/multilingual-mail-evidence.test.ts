import { describe, expect, test } from 'bun:test';
import lexicon from '@/config/otp-detection-lexicon.json';
import { extractOTP } from '@/entrypoints/background/parsing/otp.js';
import { parseAnchors } from '@/utils/email/html-scan.js';
import {
  assessOtpEvidence,
  classifyEmailCodes,
  extractCouponCodes,
} from '@/utils/otp/email-code-evidence.js';
import { MULTILINGUAL_MAIL_CASES } from '../fixtures/multilingual-mail-evidence.js';

test('the corpus covers every detection language and all eight UI languages', () => {
  const languages = new Set<string>(MULTILINGUAL_MAIL_CASES.map((row) => row.lang));
  expect([...languages].sort()).toEqual(Object.keys(lexicon.otpKeywords).sort());
  expect(Object.keys(lexicon.expiryKeywords).sort()).toEqual([...languages].sort());
  expect(Object.keys(lexicon.nonOtpNumberKeywords).sort()).toEqual([...languages].sort());
  for (const locale of ['en', 'ar', 'de', 'es', 'fr', 'ja', 'th', 'zh-CN'])
    expect(languages.has(locale)).toBe(true);
});

for (const row of MULTILINGUAL_MAIL_CASES)
  describe(row.lang, () => {
    for (const code of ['012345', '1234', '1234567', '12345678', 'AB12CD', 'AB-1234', '123 456']) {
      test(`genuine ${code} remains complete in text, subject and HTML`, () => {
        const normalized = code.replace(/[- ]/g, '');
        const text = `${row.verification}: ${code}`;
        for (const label of [row.verification, row.verification.normalize('NFD')]) {
          expect(extractOTP('', `${label}: ${code}`)).toBe(normalized);
          expect(assessOtpEvidence('', `${label}: ${code}`, normalized)).toBe('supported');
        }
        expect(extractOTP(text, '')).toBe(normalized);
        expect(extractOTP('', `<p>${row.verification}:</p><div>${code}</div>`)).toBe(normalized);
        expect(extractCouponCodes('', text)).toEqual([]);
      });
    }
    test('coupons stay coupons, including multiple sections and mixed-case codes', () => {
      const body = `<p>${row.coupon}: SALE25</p><p>${row.coupon}: DEAL30</p>`;
      expect(extractCouponCodes('', body)).toEqual(['SALE25', 'DEAL30']);
      expect(extractCouponCodes('Your coupon', body)).toEqual(['SALE25', 'DEAL30']);
      expect(extractOTP('', body)).toBeNull();
      expect(classifyEmailCodes('', body, 'SALE25')).toMatchObject({
        otp: null,
        otpCandidate: null,
      });
      expect(extractCouponCodes('', `${row.coupon}: Summer25`)).toEqual(['Summer25']);
      for (const code of ['ISLAND25', 'ESTATE20', 'ESPRIT20'])
        expect(extractCouponCodes('', `${row.coupon} ${code}`)).toEqual([code]);
      expect(extractOTP(`${row.verification}: 482901`, body)).toBe('482901');
      expect(extractCouponCodes('', `${row.coupon}: ${row.absent}. ${row.coupon}: SALE25`)).toEqual(
        ['SALE25']
      );
    });
    test('an unrelated sale footer cannot turn a genuine use-code instruction into a coupon', () => {
      for (const suffix of [' to verify your account', ' to sign in', '']) {
        const body = `Use code 482901${suffix}. Special discount 20% off.`;
        expect(extractCouponCodes(row.verification, body)).toEqual([]);
        expect(extractOTP(row.verification, body)).toBe('482901');
        expect(assessOtpEvidence(row.verification, body, '482901')).toBe('supported');
      }
    });
    test('absence and ordinary numeric prose never create coupon badges', () => {
      for (const value of [row.absent, '100%', '100％', '100٪', '2026/10/24', 'SAVE20é'])
        expect([value, extractCouponCodes('', `${row.coupon}: ${value}`)]).toEqual([value, []]);
      expect(extractCouponCodes('', `${row.coupon}: FIRST25, VALID until tomorrow`)).toEqual([
        'FIRST25',
      ]);
    });
    test('durations, decimals, phones and email addresses cannot supply an OTP', () => {
      for (const value of [
        row.duration,
        '1234.56',
        '1,234',
        '12:3456',
        '100％',
        '100٪',
        `${row.phone}: 123456`,
        '123456@example.com',
      ]) {
        const text = `${row.verification}: ${value}`;
        expect([value, extractOTP('', text)]).toEqual([value, null]);
        for (const candidate of ['123456', '1234', '234', '100', row.duration.replace(/\s/g, '')]) {
          expect(assessOtpEvidence('', text, candidate)).toBe('rejected');
        }
        expect(extractOTP('', `${text}\n${row.verification}: 482901`)).toBe('482901');
      }
    });
    test('reference and order numbers remain rejected by cached/AI candidate validation', () => {
      const text = `${row.verification} help. ${lexicon.nonOtpNumberKeywords[row.lang][0]}: 123456`;
      expect(extractOTP('', text)).toBeNull();
      expect(assessOtpEvidence('', text, '123456')).toBe('rejected');
      expect(assessOtpEvidence('', `${text}\n${row.verification}: 123456`, '123456')).toBe(
        'supported'
      );
      expect(extractOTP('', `${text}\n${row.verification}: 482901`)).toBe('482901');
    });
  });

test('prose siblings and partial Unicode tokens are excluded consistently', () => {
  for (const tail of ['VALID until tomorrow', 'NONE', 'NOT_REQUIRED', 'SAVE20é'])
    expect(extractCouponCodes('', `Coupon codes: FIRST25, ${tail}`)).toEqual(['FIRST25']);
  expect(extractCouponCodes('', 'Coupon code: SAVE20. Coupon code: save20')).toEqual(['SAVE20']);
  expect(extractOTP('', 'Кодекс 482901')).toBeNull();
  expect(extractOTP('', 'Код подтверждения: 482901')).toBe('482901');
  const offer = 'Use code SALE25 at checkout for 20% off.';
  expect(extractCouponCodes('Special offers', offer)).toEqual(['SALE25']);
  expect(extractOTP('Special offers', offer)).toBeNull();
  expect(assessOtpEvidence('Special offers', offer, 'SALE25at')).toBe('rejected');
  expect(extractOTP('Your verification code: SALE25AT', offer)).toBe('SALE25AT');
});

for (const label of [
  'Rabattcode lautet',
  'Code promo est',
  'Código promocional es',
  'Codice sconto è',
  'Código de desconto é',
  'Kortingscode is',
  'クーポンコードは',
  '優惠碼為',
  '할인 코드는',
  'कूपन कोड है',
  'รหัสส่วนลดคือ',
]) {
  test(`coupon label connector stays attached to its actual code: ${label}`, () => {
    const text = `${label}: SALE25`;
    expect(extractCouponCodes('', text)).toEqual(['SALE25']);
    expect(extractOTP('', text)).toBeNull();
  });
}

test('unclosed link text is excluded without changing navigation extraction defaults', () => {
  const html = 'Your code: <a href="/confirm">123456';
  expect(parseAnchors(html)).toEqual([]);
  expect(parseAnchors(html, { includeUnclosed: true })).toHaveLength(1);
  expect(extractOTP('', html)).toBeNull();
  expect(assessOtpEvidence('', html, '123456')).toBe('rejected');
  expect(extractOTP('Your code: 482901', html)).toBe('482901');
});
