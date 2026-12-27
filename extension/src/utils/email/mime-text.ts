/** Decode MIME byte encodings before interpreting the declared text charset. */
export function decodeMimeText(body: string, headers: string): string | null {
  const encoding = /^content-transfer-encoding:\s*([^\s;]+)/im.exec(headers)?.[1]?.toLowerCase();
  const type = /^content-type:[^\r\n]*/im.exec(headers)?.[0] || '';
  const charset = /charset\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(type);
  const label = charset?.[1] || charset?.[2] || 'utf-8';
  let bytes: Uint8Array;
  if (encoding === 'base64') {
    try {
      bytes = Uint8Array.from(atob(body.replace(/\s+/g, '')), (char) => char.charCodeAt(0));
    } catch {
      return null;
    }
  } else if (encoding === 'quoted-printable') {
    const octets: number[] = [];
    for (const token of body.replace(/=\r?\n/g, '').matchAll(/=([0-9a-f]{2})|([^=]+|=)/gi)) {
      if (token[1]) octets.push(parseInt(token[1], 16));
      else for (const byte of new TextEncoder().encode(token[2])) octets.push(byte);
    }
    bytes = new Uint8Array(octets);
  } else {
    // Raw UTF-8 has already become JS text. Reinterpreting it as bytes loses
    // emoji. Legacy 7-bit encodings (notably ISO-2022-JP) still require decoding.
    if (
      /^(?:utf-?8|us-ascii|ascii)$/i.test(label) ||
      Array.from(body).some((char) => char.charCodeAt(0) > 255)
    )
      return body;
    bytes = Uint8Array.from(body, (char) => char.charCodeAt(0));
  }
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** RFC 2047 B/Q words; ordinary Unicode and undecodable words remain intact. */
export function decodeMimeHeader(value: string): string {
  return value
    .replace(/(=\?[^?\s]+\?[bq]\?[^?]*\?=)[\t \r\n]+(?==\?[^?\s]+\?[bq]\?)/gi, '$1')
    .replace(
      /=\?([^?\s]+)\?([bq])\?([^?]*)\?=/gi,
      (word: string, charset: string, encoding: string, text: string) => {
        try {
          const binary =
            encoding.toLowerCase() === 'b'
              ? atob(text)
              : text
                  .replace(/_/g, ' ')
                  .replace(/=([0-9a-f]{2})/gi, (_: string, hex: string) =>
                    String.fromCharCode(parseInt(hex, 16))
                  );
          return new TextDecoder(charset, { fatal: true }).decode(
            Uint8Array.from(binary, (char) => char.charCodeAt(0))
          );
        } catch {
          return word;
        }
      }
    );
}

/** Read only the MIME envelope, never a similarly named line in its body. */
export function readMimeHeader(source: string | undefined, name: string): string | undefined {
  if (!source || !/^[a-z-]+$/i.test(name)) return undefined;
  const separator = /\r?\n\r?\n/.exec(source);
  if (!separator || separator.index > 262_144) return undefined;
  const headers = source.slice(0, separator.index).replace(/\r?\n[\t ]+/g, ' ');
  return new RegExp(`^${name}:[\\t ]*(.*)$`, 'im').exec(headers)?.[1];
}
