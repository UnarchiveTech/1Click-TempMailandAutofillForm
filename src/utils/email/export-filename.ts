/** Keep international text and whole emoji while excluding path/control characters. */
export function emailExportFilename(value: string, fallback = 'email', maxBytes = 160): string {
  const clean = value
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '_')
    .replace(/\s+/gu, ' ')
    .replace(/^[. ]+|[. ]+$/g, '');
  const encoder = new TextEncoder();
  const Segmenter = (
    Intl as typeof Intl & {
      Segmenter?: new (
        locale: undefined,
        options: { granularity: 'grapheme' }
      ) => { segment(text: string): Iterable<{ segment: string }> };
    }
  ).Segmenter;
  const segments =
    typeof Segmenter === 'function'
      ? Array.from(
          new Segmenter(undefined, { granularity: 'grapheme' }).segment(clean),
          (part) => part.segment
        )
      : Array.from(clean);
  let result = '',
    bytes = 0;
  for (const segment of segments) {
    const size = encoder.encode(segment).length;
    if (bytes + size > maxBytes) break;
    result += segment;
    bytes += size;
  }
  result = result.replace(/[. ]+$/g, '') || fallback;
  return /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(result) ? `_${result}` : result;
}
