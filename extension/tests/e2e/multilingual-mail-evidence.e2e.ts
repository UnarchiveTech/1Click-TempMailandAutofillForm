import { MULTILINGUAL_MAIL_CASES } from '../unit/fixtures/multilingual-mail-evidence';
import { expect, readStoredTestMail, test } from './fixtures';

for (let offset = 0; offset < MULTILINGUAL_MAIL_CASES.length; offset += 4) {
  const cases = MULTILINGUAL_MAIL_CASES.slice(offset, offset + 4);
  test(`multilingual rescan and badges: ${cases.map((row) => row.lang).join(', ')}`, async ({
    extensionPage: page,
    context,
    previewBase,
  }) => {
    if (previewBase) {
      const background = context.pages().find((tab) => tab.url().endsWith('/background.html'));
      expect(await background?.evaluate(() => document.characterSet)).toBe('UTF-8');
    }
    await page.setViewportSize({ width: 360, height: 600 });
    await page.evaluate(async (rows) => {
      const messages = rows.flatMap((row) =>
        [
          { kind: 'real', body: `${row.verification}: 012345`, otp: '012345' },
          {
            kind: 'coupon',
            body: `<p>${row.coupon} ISLAND25</p><p>${row.coupon}: DEAL30</p>`,
            otp: 'ISLAND25',
          },
          {
            kind: 'absent',
            body: `${row.coupon}: ${row.absent}`,
            couponCode: 'NONE',
            otp: '123456',
          },
          { kind: 'duration', body: `${row.verification}: ${row.duration}`, otp: '24ore' },
          { kind: 'phone', body: `${row.verification}: ${row.phone}: 123456`, otp: '123456' },
          { kind: 'decimal', body: `${row.verification}: 1234.56`, otp: '1234' },
          { kind: 'email', body: `${row.verification}: 123456@example.com`, otp: '123456' },
          { kind: 'percent', body: `${row.verification}: 100％`, otp: '100' },
          {
            kind: 'authfooter',
            body: 'Use code 482901. Special discount 20% off.',
            otp: '482901',
            couponCode: '482901',
          },
          { kind: 'commerce', body: 'Use code SALE25 at checkout for 20% off.', otp: 'SALE25at' },
        ].map((item) => ({
          ...item,
          id: `${row.lang}-${item.kind}`,
          subject:
            item.kind === 'authfooter' ? row.verification : `mailcase-${row.lang}-${item.kind}`,
          body_html: item.body,
          from: 'no-reply@example.com',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        }))
      );
      await chrome.storage.local.set({
        threadGrouping: false,
        emailListPageSize: 50,
        stripsEdgeCollapsed: true,
        'storedEmailsByAddress_demo-inbox-1': messages,
      });
      const result = await chrome.runtime.sendMessage({
        type: 'rescanEmailsForDetection',
        includeArchived: true,
      });
      if (!result?.success) throw new Error('Multilingual rescan failed');
    }, cases);
    const messages = await readStoredTestMail(page);
    for (const row of cases) {
      const real = messages.find((message: { id: string }) => message.id === `${row.lang}-real`);
      if (!real) throw new Error(`Missing ${row.lang} verification fixture`);
      expect(real.otp, JSON.stringify(real)).toBe('012345');
      expect(real.couponCodes).toEqual([]);
      const auth = messages.find(
        (message: { id: string }) => message.id === `${row.lang}-authfooter`
      );
      if (!auth) throw new Error(`Missing ${row.lang} authentication fixture`);
      expect(auth.otp).toBe('482901');
      expect(auth.couponCodes).toEqual([]);
      const commerce = messages.find(
        (message: { id: string }) => message.id === `${row.lang}-commerce`
      );
      if (!commerce) throw new Error(`Missing ${row.lang} commerce fixture`);
      expect(commerce.otp).toBeNull();
      expect(commerce.otpCandidate).toBeNull();
      expect(commerce.couponCodes).toEqual(['SALE25']);
      for (const kind of ['coupon', 'absent', 'duration', 'phone', 'decimal', 'email', 'percent']) {
        const message = messages.find((mail: { id: string }) => mail.id === `${row.lang}-${kind}`);
        if (!message) throw new Error(`Missing ${row.lang} ${kind} fixture`);
        expect(message.otp, JSON.stringify(message)).toBeNull();
        expect(message.otpCandidate, `${row.lang} ${kind}`).toBeNull();
        expect(message.couponCodes, JSON.stringify(message)).toEqual(
          kind === 'coupon' ? ['ISLAND25', 'DEAL30'] : []
        );
      }
    }
    await page.reload();
    for (const row of cases) {
      const coupon = page.locator(`#email-button-${row.lang}-coupon`);
      await expect(coupon).toBeVisible();
      await expect(coupon.locator('[data-coupon-badge]')).toHaveCount(2);
      await expect(coupon.locator('[data-otp-uncertain], [id^="otp-badge-"]')).toHaveCount(0);
      await expect(page.locator(`#otp-badge-${row.lang}-real`)).toContainText('012345');
    }
  });
}
