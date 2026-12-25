import { decodeMimeHeader } from './mime-text.js';

/** Match one named MIME attachment. Ambiguous names require the download path. */
export function mimeAttachmentBytes(
  source: string,
  filename: string,
  maxBytes: number
): Uint8Array | null {
  if (!source || source.length > maxBytes * 2 || !filename) return null;
  const matches: Uint8Array[] = [];
  let visited = 0;
  let truncated = false;
  const visit = (part: string, depth: number) => {
    if (++visited > 256 || depth > 12) {
      truncated = true;
      return;
    }
    const separator = /\r?\n\r?\n/.exec(part);
    if (!separator) return;
    const headers = part.slice(0, separator.index).replace(/\r?\n[\t ]+/g, ' ');
    const body = part.slice(separator.index + separator[0].length);
    const type = /^content-type:\s*([^\r\n]+)/im.exec(headers)?.[1] || '';
    if (/^multipart\//i.test(type)) {
      const boundary = /boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(type);
      const token = boundary?.[1] || boundary?.[2];
      if (!token || token.length > 200) return;
      const delimiter = new RegExp(
        `^--${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(--)?[\\t ]*\\r?$`,
        'gm'
      );
      let start: number | undefined;
      for (const match of body.matchAll(delimiter)) {
        if (start !== undefined)
          visit(
            body
              .slice(start, match.index)
              .replace(/^\r?\n/, '')
              .replace(/\r?\n$/, ''),
            depth + 1
          );
        if (match[1]) return;
        start = match.index + match[0].length;
      }
      return;
    }
    const fileHeaders = headers
      .split(/\r?\n/)
      .filter((line) => /^content-(?:type|disposition):/i.test(line))
      .join('\n');
    const name = /(?:filename|name)\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(fileHeaders);
    if (decodeMimeHeader(name?.[1] || name?.[2] || '') !== filename) return;
    const encoding = /^content-transfer-encoding:\s*([^\s;]+)/im.exec(headers)?.[1]?.toLowerCase();
    try {
      let binary: string;
      if (encoding === 'base64') binary = atob(body.replace(/\s/g, ''));
      else if (encoding === 'quoted-printable')
        binary = body
          .replace(/=\r?\n/g, '')
          .replace(/=([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      else if (Array.from(body).every((char) => char.charCodeAt(0) <= 255)) binary = body;
      else return;
      if (binary.length > maxBytes) throw new Error('tooLarge');
      for (let i = 0; i < binary.length; i++) if (binary.charCodeAt(i) > 255) return;
      matches.push(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
    } catch (error) {
      if (error instanceof Error && error.message === 'tooLarge') throw error;
    }
  };
  visit(source, 0);
  return !truncated && matches.length === 1 ? matches[0] : null;
}
