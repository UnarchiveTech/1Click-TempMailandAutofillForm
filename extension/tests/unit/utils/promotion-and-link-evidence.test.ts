import { expect, test } from 'bun:test';
import { extractOTP } from '@/entrypoints/background/parsing/otp.js';
import { extractDealSummary } from '@/utils/email/deal-summary.js';
import { cleanEmailDisplayText } from '@/utils/email/message-display-text.js';
import {
  assessOtpEvidence,
  classifyEmailCodes,
  extractCouponCodes,
} from '@/utils/otp/email-code-evidence.js';

for (const [text, candidate] of [
  ['Eleições 2026:', 'es2026'],
  ['Eleições 2026:', 'es2026'],
  ['Code: caféABC123', 'ABC123'],
  ['2+1 GRATIS!?', '1GRATIS'],
  ['2 + 1 FREE!', '1FREE'],
]) {
  test(`ordinary prose does not supply an OTP: ${text}`, () => {
    expect(extractOTP('Verification information', text)).toBeNull();
    expect(assessOtpEvidence('Verification information', text, candidate)).toBe('rejected');
    expect(extractOTP('', `${text}\nYour verification code: 482901`)).toBe('482901');
  });
}

for (const link of [
  'https://example.com/123456',
  'https://example.com/verify?code=123456',
  'www.example.com/123456',
  'example.com/verify/123456',
  '<a href="/confirm?code=123456">123456</a>',
  '<a href="https://example.com/confirm"><b>123456</b></a>',
]) {
  test(`linked tokens are not OTP evidence: ${link}`, () => {
    expect(extractOTP('Your verification code', link)).toBeNull();
    expect(assessOtpEvidence('Your verification code', link, '123456')).toBe('rejected');
    expect(extractOTP('', `${link}\nYour verification code: 123456`)).toBe('123456');
  });
}

const promotion =
  '<p>Buy One Get One Free using code <b>FABFREE</b></p>' +
  '<p>Treat yourself to a HUGE <b>60% OFF</b><span>using code</span><b>60TREAT</b></p>' +
  '<p>Discount Code PUMPIT</p><p>Save <b>30%</b> when buying a bundle</p><p>save 75%!</p>';

test('separate offer sections retain all coupons and the complete discount range', () => {
  expect(extractCouponCodes('', promotion)).toEqual(['FABFREE', '60TREAT', 'PUMPIT']);
  expect(extractOTP('Ends Today! BOGOF', promotion)).toBeNull();
  const result = classifyEmailCodes('Ends Today! BOGOF', promotion, '60TREAT');
  expect(result.otp).toBeNull();
  expect(result.otpCandidate).toBeNull();
  expect(result.dealSummary).toEqual({ kind: 'percentage', min: 30, max: 75 });
  expect(extractDealSummary('', 'Discount 20% off; tax 5%; battery 90%')).toEqual({
    kind: 'percentage',
    min: 20,
    max: 20,
  });
});

test('multiple promotions do not veto an independently explicit authentication code', () => {
  expect(extractOTP('Your verification code: 482901', promotion)).toBe('482901');
});

test('subjects trim ordinary, nonbreaking and full-width outer spaces', () => {
  expect(cleanEmailDisplayText('  \t【新着30件】物件情報 2026/10/18\u3000\n')).toBe(
    '【新着30件】物件情報 2026/10/18'
  );
  expect(cleanEmailDisplayText('&nbsp; Subject &#x3000;')).toBe('Subject');
});
