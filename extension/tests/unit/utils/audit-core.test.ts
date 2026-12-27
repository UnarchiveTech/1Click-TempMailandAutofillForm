import { describe, expect, test } from 'bun:test';
import { senderDomainOf } from '@/utils/otp/otp-auto-copy.js';
import { highlightMatches } from '@/utils/search/search-shortcuts.js';
import { mailboxTimestamp } from '@/utils/time/mail-timestamp.js';
import { createHoldController } from '@/utils/ui/gesture-selection.js';

describe('audit regressions', () => {
  test('auto-copy ignores an address planted in the display name', () => {
    expect(senderDomainOf('"security@github.com" <x@evil.example>')).toBe('evil.example');
  });

  test('highlighting never splits an HTML entity', () => {
    const html = highlightMatches('Tom & <b>', ['amp', 'lt'], 'h');
    expect(html).toBe('Tom &amp; &lt;b&gt;');
  });

  test('a late release after a long press still suppresses the click', async () => {
    const hold = createHoldController({ holdMs: 1, suppressClickMs: 30 });
    hold.start('row', () => {});
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(hold.isSuppressingClick()).toBe(false);
    hold.cancel('row');
    expect(hold.isSuppressingClick()).toBe(true);
  });

  test('mail older than a week names its month, and year when it differs', () => {
    const labels = { new: 'n', yesterday: 'y', unknown: 'u' };
    const now = new Date(2026, 9, 24, 12).getTime();
    const at = (date: Date) => mailboxTimestamp(date.getTime(), now, 'en-US', '24', labels);
    expect(at(new Date(2026, 6, 3))).toBe('Jul 3');
    expect(at(new Date(2025, 6, 3))).toBe('Jul 3, 2025');
  });
});
