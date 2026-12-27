import { expect, test } from 'bun:test';
import { extractOTP } from '@/entrypoints/background/parsing/otp.js';
import { extractDealSummary } from '@/utils/email/deal-summary.js';
import { assessOtpEvidence, classifyEmailCodes } from '@/utils/otp/email-code-evidence.js';

for (const text of [
  '24 - 31 October',
  '24–31 Oct',
  'October 24—31',
  '24 - 31 octobre',
  '24 - 31 de octubre',
  '24–31 Oktober',
  '24–31 10月',
  '24–31 10월',
  '0 pts',
  '1234 points',
  '123456 pts',
  '0pts',
  '24 puntos',
  '500 Punkte',
]) {
  test(`calendar/score prose is never an OTP: ${text}`, () => {
    expect(
      extractOTP(
        'Account verification information',
        `<div>${text}</div>`,
        undefined,
        'auth@example.com'
      )
    ).toBeNull();
    const candidate =
      text.startsWith('24') || text.startsWith('October')
        ? '2431'
        : text.replace(/[^a-z0-9]/gi, '');
    expect(assessOtpEvidence('Verification', text, candidate, 'auth@example.com')).toBe('rejected');
  });
}

test('prose exclusions do not consume a separate real code or legitimate spaced code', () => {
  expect(extractOTP('24 - 31 October', '<p>123456 pts</p><p>Your code: 482901</p>')).toBe('482901');
  expect(extractOTP('', 'Your verification code: 24 - 31')).toBe('2431');
  expect(assessOtpEvidence('', 'Your code: 123456. Balance 123456 pts', '123456')).toBe(
    'supported'
  );
});

test('discount summaries use evidence, not every percentage in the message', () => {
  expect(extractDealSummary('30% off', '12% on shoes; Tax 8%; battery 99%')).toEqual({
    kind: 'percentage',
    min: 12,
    max: 30,
  });
  expect(extractDealSummary('Save 20%', '20% off again')).toEqual({
    kind: 'percentage',
    min: 20,
    max: 20,
  });
  expect(extractDealSummary('12–30% off', '')).toEqual({ kind: 'percentage', min: 12, max: 30 });
  expect(extractDealSummary('15,5% de descuento', '')).toEqual({
    kind: 'percentage',
    min: 15.5,
    max: 15.5,
  });
  expect(extractDealSummary('Progress 80%', 'Tax 20%. 150% off. 0% off')).toBeNull();
  expect(classifyEmailCodes('70% off', '', null)).toMatchObject({
    isDeal: true,
    dealSummary: { kind: 'percentage', min: 70, max: 70 },
  });
});

test('one explicit strikethrough price pair keeps currency and original display text', () => {
  for (const body of [
    '<p><s>$80.00</s> $68.00</p>',
    '<p><del><b>$80.00</b></del> <strong>$68.00</strong></p>',
    '<p><span style="text-decoration: line-through">$80.00</span> $68.00</p>',
  ])
    expect(extractDealSummary('', body)).toEqual({
      kind: 'price',
      original: '$80.00',
      current: '$68.00',
    });
  expect(extractDealSummary('', '<p><strike>80,00 €</strike> 68,00 €</p>')).toEqual({
    kind: 'price',
    original: '80,00 €',
    current: '68,00 €',
  });
  expect(extractDealSummary('', '<p><s>$80.00</s> $68.00</p><p><s>$100</s> $90</p>')).toEqual({
    kind: 'multiple',
  });
  expect(extractDealSummary('', '<p><s>$80</s> $68</p>'.repeat(2))).toEqual({ kind: 'multiple' });
});

test('never invents a price pair from ordinary, unrelated, higher or mixed-currency amounts', () => {
  for (const body of [
    '<p>$80.00 $68.00</p>',
    '<p><s>$80</s></p><p>$68</p>',
    '<p><s>$80</s> €68</p>',
    '<p><s>$80</s> $90</p>',
    '<!--<s>$80</s> $68--><script>"<s>$80</s> $68"</script>',
    '<p data-style="text-decoration:line-through">$80</p><p>$68</p>',
  ])
    expect(extractDealSummary('', body)).toBeNull();
});
