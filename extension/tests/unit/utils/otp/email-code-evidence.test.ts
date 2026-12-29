import { describe, expect, test } from 'bun:test';
import { extractOTP } from '@/entrypoints/background/parsing/otp.js';
import {
  assessOtpEvidence,
  classifyEmailCodes,
  extractCouponCode,
  extractCouponCodes,
} from '@/utils/otp/email-code-evidence.js';

describe('message code evidence', () => {
  test('rejects the account name in the forwarded service expiry MIME greeting', () => {
    const subject = 'Service Expiring Soon';
    const raw = [
      `Subject: ${subject}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      '<p>Hi B uat11,</p><p>Your service is nearing expiry.</p>',
    ].join('\r\n');
    expect(classifyEmailCodes(subject, '', 'uat11', raw)).toMatchObject({
      otp: null,
      otpCandidate: null,
    });
    expect(
      assessOtpEvidence('Verification', 'Hi B uat11,\nYour verification code: uat11', 'uat11')
    ).toBe('supported');
  });

  for (const [text, candidate] of [
    ['Up to 50% off', 'to50'],
    ['Offer ends at 2026 Oct 22', '2026'],
    ['Your verification message was sent at 21:56', '2156'],
    ['Verification help for u/max564', 'max564'],
    ['Verification help at https://reddit.com/u/max564', 'max564'],
    ['7-Year SGS warranty', '7YearSGS'],
    ['128 bits', '128bits'],
    ['256 bits', '256bits'],
    ['256-bit encryption', '256bit'],
    ['Storage includes 250 GB', '250GB'],
    ['Allowance: 500\u00a0mb', '500MB'],
    ['Free space: 250Gb', '250'],
    ['Backups use 500 MiB', '500MiB'],
    ['Next delivery in 25 minutes', 'in25'],
    ['Next delivery in 45 seconds', 'in45'],
    ['Next delivery in 12 hours', 'in12'],
    ['Next delivery in 30 days', 'in30'],
  ]) {
    test(`rejects non-code occurrence ${text}`, () => {
      expect(classifyEmailCodes('Verification notice', text, candidate)).toMatchObject({
        otp: null,
        otpCandidate: null,
      });
      expect(extractOTP('', text)).toBeNull();
    });
  }
  test('recognizes separate discount-code rows in sale email without hiding a verification code', () => {
    const body =
      'Get 60% off\nDiscount Code\nPUMPIT\n\nDiscount Code\nSAVE40\nWas £204.99, now £89.99.\nCode: AFBF56\nGet free delivery with this purchase!';
    expect(extractCouponCodes('Black Friday deals', body)).toEqual(['PUMPIT', 'SAVE40', 'AFBF56']);
    expect(assessOtpEvidence('Black Friday deals', body, 'SAVE40')).toBe('rejected');
    expect(extractOTP('Black Friday deals', body)).toBeNull();
    expect(
      classifyEmailCodes('Black Friday deals', `${body}\nYour verification code: 894372`, '894372')
        .otp
    ).toBe('894372');
    expect(
      extractOTP(
        '60% off',
        `${body}\nApply code SAVE40 at checkout. Your verification code: 894372`
      )
    ).toBe('894372');
  });
  test('prose exclusions do not hide a separate labelled OTP or a spaced hyphenated OTP', () => {
    expect(
      classifyEmailCodes('', 'User u/max564. Your verification code: max564', 'max564').otp
    ).toBe('max564');
    expect(extractOTP('', 'Your verification code: AB - 1234')).toBe('AB1234');
    expect(
      extractOTP(
        'Verification notice',
        '<div>128 bits</div><div>256-bit encryption</div><p>Your verification code: 482901</p>'
      )
    ).toBe('482901');
    expect(classifyEmailCodes('', 'Up to 50% off', null).isDeal).toBe(true);
    expect(classifyEmailCodes('', 'Battery at 50%', null).isDeal).toBe(false);
  });
  test('parenthesized local phone numbers do not become possible OTPs', () => {
    for (const body of ['Tel: (123) 4567', '(123) 4567']) {
      expect(classifyEmailCodes('Verification help', body, '1234567')).toMatchObject({
        otp: null,
        otpCandidate: null,
      });
      expect(extractOTP('Verification help', `<div>${body}</div>`)).toBeNull();
    }
    expect(extractOTP('', 'Your verification code: (482901)')).toBe('482901');
  });
  for (const duration of [
    '24 horas',
    '18 months',
    '24horas',
    '18months',
    '12 meses',
    '1234 segundos',
    '12 Stunden',
    '12 heures',
    '24小时',
    '24時間',
    '24 ชั่วโมง',
    '24 ساعة',
  ]) {
    test(`duration ${duration} is neither an OTP nor an uncertain candidate`, () => {
      const candidate = duration.replace(/\s/g, '');
      expect(extractOTP('Verification notice', `<div>${duration}</div>`)).toBeNull();
      const classification = classifyEmailCodes('Verification notice', duration, candidate);
      expect(classification.otp).toBeNull();
      expect(classification.otpCandidate).toBeNull();
    });
  }
  for (const body of [
    'Phone: 1234',
    'Phone: 123456',
    'Teléfono: 12345678',
    'Call us: +1 (202) 555-0199',
    'Phone: 020 1234 5678',
    '<a href="tel:123456"><span>123456</span></a>',
    '<a href="te&#108;&#58;123456">123456</a>',
    '<a href="TEL:+12025550199">202 555 0199</a>',
  ]) {
    test(`telephone is not verification evidence: ${body}`, () => {
      expect(extractOTP('Verification help', body)).toBeNull();
      for (const candidate of ['123456', '12345678', '5550199']) {
        if (body.includes(candidate)) {
          expect(classifyEmailCodes('Verification help', body, candidate)).toMatchObject({
            otp: null,
            otpCandidate: null,
          });
        }
      }
    });
  }
  test('a telephone or duration does not hide a later genuine code, even when digits repeat', () => {
    expect(
      extractOTP(
        'Verification',
        '<a href="tel:482901">482901</a><p>Your verification code: 482901</p>'
      )
    ).toBe('482901');
    expect(extractOTP('', 'Valid for 24 horas. Your verification code: 482901')).toBe('482901');
    expect(
      classifyEmailCodes('Verification', 'Your code: 482901. Phone: 482901', '482901').otp
    ).toBe('482901');
    expect(extractOTP('', 'Your verification code: 12345678')).toBe('12345678');
  });
  test('offer deadlines require explicit offer wording and a valid ISO calendar day', () => {
    const classify = (body: string) => classifyEmailCodes('Up to 50% off', body, null);
    expect(classify('Sale ends on 2026-11-30.').offerExpiresAt).toBe(Date.UTC(2026, 11, 1));
    expect(classify('Sale ends on 2026-11-31.').offerExpiresAt).toBeUndefined();
    expect(classify('Your receipt is dated 2026-11-30.').offerExpiresAt).toBeUndefined();
  });

  test('promotions can have a Deal badge without inventing a coupon or OTP', () => {
    expect(classifyEmailCodes('Oferta especial', 'Ahorra un 20% en tu pedido', null)).toMatchObject(
      { isDeal: true, couponCode: null, otp: null }
    );
    expect(
      classifyEmailCodes('Your verification code', 'Your code is 482901', '482901').isDeal
    ).toBe(false);
    expect(classifyEmailCodes('Coupon', 'Coupon code: SAVE20', null).isDeal).toBe(true);
  });
  for (const prose of [
    '#20 off',
    '20off',
    '20on',
    '20th November 2026',
    '20 Nov - 24 Dec 2026',
    '5 pm - 6 pm',
    '3h . Ago',
    '3h Ago',
    'group1\ngroup2\ngroup3\ngroup4',
  ]) {
    test(`does not turn ${JSON.stringify(prose)} into an OTP`, () => {
      expect(extractOTP(prose, '')).toBeNull();
      expect(extractOTP('', prose)).toBeNull();
      expect(extractOTP('', `<div>${prose}</div>`)).toBeNull();
    });
  }
  test('rejects sequential repeated prefixes even near generic code prose', () => {
    expect(
      extractOTP('', '<p>Group codes</p><div>group1</div><div>group2</div><div>group3</div>')
    ).toBeNull();
    expect(extractOTP('', 'Your verification code: group1')).toBe('group1');
  });
  test('an invalid first match cannot hide a later actual code', () => {
    expect(extractOTP('', 'Code: 20off. Your verification code: 482901')).toBe('482901');
  });
  test('keeps valid mixed codes and a year-shaped explicitly labelled code', () => {
    expect(classifyEmailCodes('', 'Your code: 2026 expires 22 minutes later', '2026').otp).toBe(
      '2026'
    );
    expect(classifyEmailCodes('Your code: 2026', '', '2026').otp).toBe('2026');
    expect(classifyEmailCodes('', '認証コード: AB12CD', 'AB12CD').otp).toBe('AB12CD');
  });
  test('cached or AI-reported years in calendar context are rejected even near OTP wording', () => {
    expect(
      classifyEmailCodes('OTP expiry', 'Expires on 20th November 2026', '2026').otp
    ).toBeNull();
    expect(
      classifyEmailCodes('OTP expiry', 'Expires on 20th November 2026', '2026').otpCandidate
    ).toBeNull();
    expect(classifyEmailCodes('Your code: 2026', 'Expires on 20th November 2026', '2026').otp).toBe(
      '2026'
    );
  });
  test('unrecognized language and unlabelled codes are manual candidates', () => {
    expect(classifyEmailCodes('', '482901', '482901')).toMatchObject({
      otp: null,
      otpCandidate: '482901',
    });
    expect(assessOtpEvidence('', 'কোড: 482901', '482901')).toBe('uncertain');
  });
  const coupons = [
    'Coupon code: SAVE20',
    'Rabattcode: SPAREN20',
    'Code promo : ETE20',
    'Código de descuento: AHORRA20',
    'رمز الخصم: SALE20',
    'クーポンコード: SALE20',
    '优惠码：SALE20',
    'รหัสส่วนลด: SALE20',
  ];
  for (const text of coupons)
    test(`separates coupon ${text}`, () => {
      const coupon = extractCouponCode('', text);
      expect(coupon).toBeTruthy();
      expect(classifyEmailCodes('', text, coupon)).toMatchObject({
        couponCode: coupon,
        otp: null,
        otpCandidate: null,
      });
      expect(extractOTP('', text)).toBeNull();
    });
  test('coupon and actual OTP may coexist in one message', () => {
    const text = 'Coupon code: SAVE20. Your verification code: 482901';
    expect(extractOTP('', text)).toBe('482901');
    expect(classifyEmailCodes('', text, '482901')).toMatchObject({
      otp: '482901',
      couponCode: 'SAVE20',
    });
  });
  test('discount amounts and coupon instructions alone do not invent coupons', () => {
    expect(extractCouponCode('20% off', 'Save today')).toBeUndefined();
    expect(extractCouponCode('', 'Your coupon code is below')).toBeUndefined();
  });
  test('voucher prose does not precede the real code with an invented coupon', () => {
    expect(
      extractCouponCodes(
        "Reminder: Don't forget your $10 OFF voucher!",
        '<p>Redeem your voucher and enjoy instant savings!</p><p>Voucher Code: WELCOME10</p><p>Promo code is applicable with a minimum spend of $50. Promo code can only be redeemed online. Promo code is non-stackable with other promo codes.</p>'
      )
    ).toEqual(['WELCOME10']);
  });
  test('retains distinct coupons, comma-separated siblings and one badge per repeated code', () => {
    expect(
      extractCouponCodes(
        '',
        'Coupon code: SAVE20, EXTRA10 and DEAL25. Voucher code: SHIPFREE. Coupon code: SAVE20.'
      )
    ).toEqual(['SAVE20', 'EXTRA10', 'DEAL25', 'SHIPFREE']);
    expect(extractCouponCodes('', 'Code promo: ete. Gutschein und Angebote.')).toEqual(['ete']);
    expect(extractCouponCodes('70% off', 'Only this weekend — no code required')).toEqual([]);
  });
  test('recognizes use-code promotions and rejects every labelled coupon, not just the first', () => {
    expect(extractCouponCode('20% off', 'Use code SAVE20')).toBe('SAVE20');
    expect(extractOTP('', 'Coupon code: SAVE20. Voucher code: DEAL25')).toBeNull();
  });
  for (const subject of [
    'Appointment reminder',
    'Erinnerung',
    'Rappel',
    'Recordatorio',
    'تذكير',
    'リマインダー',
    '提醒',
    'แจ้งเตือน',
  ])
    test(`recognizes reminder ${subject}`, () => {
      expect(classifyEmailCodes(subject, '', null).isReminder).toBe(true);
    });
  test('does not call routine verification or marketing a reminder', () => {
    expect(
      classifyEmailCodes('Your verification code', 'Never share this code', '482901').isReminder
    ).toBe(false);
    expect(classifyEmailCodes('Sale', 'Special offers today', null).isReminder).toBe(false);
  });

  test('cold large messages keep coupon, reminder and OTP evidence at the end', () => {
    const prose = '<p>Ordinary delivery information with no verification or coupon.</p>'.repeat(
      4000
    );
    const body = `${prose}<p>クーポンコード: SAVE20, EXTRA10</p><p>Your verification code: 482901</p>`;
    expect(classifyEmailCodes('Reminder', body, '482901')).toMatchObject({
      otp: '482901',
      couponCodes: ['SAVE20', 'EXTRA10'],
      isDeal: true,
      isReminder: true,
    });
    expect(classifyEmailCodes('Ordinary update', prose, null)).toMatchObject({
      otp: null,
      couponCodes: [],
      isDeal: false,
      isReminder: false,
    });
  });
});
