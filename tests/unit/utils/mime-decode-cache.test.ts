import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import {
  extractHtmlPartFromRawSource,
  extractPlainTextPartFromRawSource,
} from '@/utils/email/mime-html.js';
import * as mimeText from '@/utils/email/mime-text.js';
import { createTextEvidenceCache } from '@/utils/email/text-evidence-cache.js';

afterAll(() => mock.restore());

test('unchanged raw MIME decodes once; changed content and part kind stay independent', () => {
  const decode = spyOn(mimeText, 'decodeMimeText');
  const raw =
    'Subject: Unique cache fixture\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n<p>你好 🌍</p>';
  try {
    expect(extractHtmlPartFromRawSource(raw)).toBe('<p>你好 🌍</p>');
    expect(extractHtmlPartFromRawSource(`${raw}`)).toBe('<p>你好 🌍</p>');
    expect(decode).toHaveBeenCalledTimes(1);
    expect(extractPlainTextPartFromRawSource(raw)).toBeNull();
    expect(extractHtmlPartFromRawSource(raw.replace('你好', 'Bonjour'))).toBe('<p>Bonjour 🌍</p>');
    expect(decode).toHaveBeenCalledTimes(2);
  } finally {
    decode.mockRestore();
  }
});

test('multipart HTML and plain text return their own decoded evidence', () => {
  const raw =
    'Content-Type: multipart/alternative; boundary="cache-fixture"\r\n\r\n--cache-fixture\r\nContent-Type: text/plain\r\n\r\nPlain text\r\n--cache-fixture\r\nContent-Type: text/html\r\n\r\n<p>HTML text</p>\r\n--cache-fixture--';
  expect(extractHtmlPartFromRawSource(raw)).toBe('<p>HTML text</p>');
  expect(extractPlainTextPartFromRawSource(raw)).toBe('Plain text');
});

test('decoded results count toward the retention budget', () => {
  const cached = createTextEvidenceCache<string>((value) => value, {
    maxBytes: 128 * 1024,
    resultBytes: (value) => value.length * 2,
  });
  let calls = 0;
  const large = () => {
    calls++;
    return 'x'.repeat(40 * 1024);
  };
  cached(['tiny source'], large);
  cached(['tiny source'], large);
  expect(calls).toBe(1);
  // A second 80 KB entry cannot fit beside the first, so the oldest is dropped.
  cached(['other source'], () => {
    calls++;
    return 'y'.repeat(40 * 1024);
  });
  cached(['tiny source'], large);
  expect(calls).toBe(3);
});
