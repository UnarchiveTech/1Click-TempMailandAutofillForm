import { expect, test } from 'bun:test';
import { mimeAttachmentBytes } from '@/utils/email/mime-attachment.js';

const source =
  'Content-Type: multipart/mixed; boundary="b"\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nhello\r\n--b\r\nContent-Type: application/octet-stream; name="a.bin"\r\nContent-Disposition: attachment; filename="a.bin"\r\nContent-Transfer-Encoding: base64\r\n\r\nAAEC/w==\r\n--b--\r\n';
test('extracts exact binary octets without text charset conversion', () => {
  expect(Array.from(mimeAttachmentBytes(source, 'a.bin', 1000) || [])).toEqual([0, 1, 2, 255]);
  expect(mimeAttachmentBytes(source, 'missing.bin', 1000)).toBeNull();
});
test('duplicate filenames are ambiguous and oversized raw messages remain bounded', () => {
  const duplicate = source.replace(
    '--b--',
    source.slice(source.indexOf('--b\r\nContent-Type: application'))
  );
  expect(mimeAttachmentBytes(duplicate, 'a.bin', 1000)).toBeNull();
  expect(mimeAttachmentBytes(source, 'a.bin', 2)).toBeNull();
});
