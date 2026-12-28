import { describe, expect, test } from 'bun:test';
import { extractHtmlPartFromRawSource, mapMessageItem } from '@/utils/email/provider-fetch.js';

const attachmentMapping = {
  enabled: true,
  path: 'att_info',
  hasAttachmentFlagPath: 'att',
  fields: {
    filename: 'f',
    mimeType: 't',
    partNumber: 'p',
    downloadUrl: null as string | null,
  },
};

test('decoded subject and plain-body fields carry single-pass provenance', () => {
  const mapped = mapMessageItem(
    { subject: '&euro;4 &amp;lt;tag&amp;gt;', body: 'Don&rsquo;t' },
    {
      subject: { path: 'subject', transform: 'htmlEntityDecode' },
      body_plain: { path: 'body', transform: ['htmlEntityDecode', 'trim'] },
    },
    undefined
  );
  expect(mapped.subject).toBe('€4 &lt;tag&gt;');
  expect(mapped.body_plain).toBe('Don’t');
  expect(mapped.decodedTextFields).toEqual(['subject', 'body_plain']);
});

describe('mapMessageItem hasAttachment flag', () => {
  test('sets hasAttachment when the list flag is "1"', () => {
    const mapped = mapMessageItem(
      { att: '1', att_info: [{ f: 'scan.pdf', t: 'application/pdf', p: '2' }] },
      null,
      attachmentMapping
    );
    expect(mapped.hasAttachment).toBe(true);
    expect(Array.isArray(mapped.attachments)).toBe(true);
  });

  test('does not set hasAttachment when the flag is "0"', () => {
    const mapped = mapMessageItem({ att: '0' }, null, attachmentMapping);
    expect(mapped.hasAttachment).toBeUndefined();
  });

  test('ignores a missing or empty flag', () => {
    expect(mapMessageItem({}, null, attachmentMapping).hasAttachment).toBeUndefined();
    expect(mapMessageItem({ att: '' }, null, attachmentMapping).hasAttachment).toBeUndefined();
    expect(mapMessageItem({ att: null }, null, attachmentMapping).hasAttachment).toBeUndefined();
  });

  test('treats truthy non-numeric flags as attached', () => {
    expect(mapMessageItem({ att: true }, null, attachmentMapping).hasAttachment).toBe(true);
    expect(mapMessageItem({ att: 'yes' }, null, attachmentMapping).hasAttachment).toBe(true);
  });

  test('no flag path configured leaves hasAttachment unset', () => {
    const noFlag = { ...attachmentMapping, hasAttachmentFlagPath: undefined };
    expect(mapMessageItem({ att: '1' }, null, noFlag).hasAttachment).toBeUndefined();
  });
});

describe('extractHtmlPartFromRawSource', () => {
  const multipartRaw = `Delivered-To: aa@sharklasers.com
Content-Type: multipart/alternative; boundary="_av-EIxz-JyoJIfI7spUI7kcZA"

--_av-EIxz-JyoJIfI7spUI7kcZA
Content-Type: text/plain; charset=utf-8
Content-Transfer-Encoding: quoted-printable

Plain text part
--_av-EIxz-JyoJIfI7spUI7kcZA
Content-Type: text/html; charset=utf-8
Content-Transfer-Encoding: quoted-printable

<table style=3D"background-color:#ffffff">\r\n  <tr><td>Hello</td></tr>\r\n</table>
--_av-EIxz-JyoJIfI7spUI7kcZA--
`;

  test('extracts and quoted-printable-decodes the HTML part of a multipart message', () => {
    const html = extractHtmlPartFromRawSource(multipartRaw);
    expect(html).not.toBeNull();
    expect(html).toContain('<table');
    expect(html).toContain('background-color:#ffffff');
    expect(html).toContain('<td>Hello</td>');
    expect(html).not.toContain('Plain text part');
  });

  test('decodes base64-encoded HTML parts', () => {
    const html = '<h1>Base64 Body</h1>';
    const b64 = btoa(html);
    const raw = `Content-Type: multipart/alternative; boundary="b"\r\n\r\n--b\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64}\r\n--b--\r\n`;
    expect(extractHtmlPartFromRawSource(raw)).toBe(html);
  });

  test('handles a single-part HTML message without multipart boundary', () => {
    const raw = 'Content-Type: text/html; charset=UTF-8\r\n\r\n<p>Single part</p>';
    expect(extractHtmlPartFromRawSource(raw)).toBe('<p>Single part</p>');
  });
  test('single-part quoted-printable restores attributes, soft wraps and UTF-8 bytes', () => {
    const raw =
      'DKIM-Signature: a=rsa-sha256; h=Content-Type: Content-Transfer-Encoding: Subject;\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n<table wi=\r\ndth=3D"600"><tr><td>Don=E2=80=99t pay =E2=82=AC4</td></tr></table>';
    expect(extractHtmlPartFromRawSource(raw)).toBe(
      '<table width="600"><tr><td>Don’t pay €4</td></tr></table>'
    );
  });
  test('single-part base64 honours UTF-8, and declared plain text is not promoted to HTML', () => {
    const html = '<p>日本語 €</p>';
    const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(html)));
    expect(
      extractHtmlPartFromRawSource(
        `Content-Type: text/html\nContent-Transfer-Encoding: base64\n\n${encoded}`
      )
    ).toBe(html);
    expect(extractHtmlPartFromRawSource('Content-Type: text/plain\n\n<p>literal</p>')).toBeNull();
    expect(
      extractHtmlPartFromRawSource(
        'Content-Type: text/html\nContent-Transfer-Encoding: base64\n\n%%broken%%'
      )
    ).toBeNull();
  });
  test('nested multipart uses folded/unquoted boundaries and excludes HTML attachments', () => {
    const raw =
      'Content-Type: multipart/mixed;\n boundary=outer\n\n--outer\nContent-Type: text/html\nContent-Disposition: attachment\n\n<p>attachment</p>\n--outer\nContent-Type: multipart/alternative; boundary=inner\n\n--inner\nContent-Type: text/html; charset=windows-1252\nContent-Transfer-Encoding: quoted-printable\n\n<p>=80 offer</p>\n--inner--\n--outer--';
    expect(extractHtmlPartFromRawSource(raw)).toBe('<p>€ offer</p>');
    expect(extractHtmlPartFromRawSource('<html>\n\n<p>headerless</p></html>')).toContain('<html>');
  });

  test('returns null for a raw source with no HTML part', () => {
    const raw = `Content-Type: multipart/alternative; boundary="b"\r\n\r\n--b\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nOnly plain\r\n--b--\r\n`;
    expect(extractHtmlPartFromRawSource(raw)).toBeNull();
  });

  test('returns null for empty input', () => {
    expect(extractHtmlPartFromRawSource('')).toBeNull();
    expect(extractHtmlPartFromRawSource(undefined as unknown as string)).toBeNull();
  });
});
