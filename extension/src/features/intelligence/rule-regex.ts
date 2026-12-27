import { RE2JS } from 're2js';

type PatternInput = { text: string };
const compiledPatterns = new WeakMap<PatternInput, { text: string; pattern: RE2JS | null }>();

export function lookupRuleRegex(input: PatternInput): RE2JS | null {
  const cached = compiledPatterns.get(input);
  if (cached?.text === input.text) return cached.pattern;
  let pattern: RE2JS | null = null;
  if (input.text.trim() && input.text.length <= 160) {
    try {
      // Ordinary RE2 syntax only. Lookaround extensions are deliberately disabled.
      const compiled = RE2JS.compile(input.text, RE2JS.CASE_INSENSITIVE);
      if (compiled.programSize() <= 512) pattern = compiled;
    } catch {
      // A partially typed or imported pattern may not be valid RE2 syntax.
    }
  }
  compiledPatterns.set(input, { text: input.text, pattern });
  return pattern;
}

export const MAX_REGEX_INPUT = 16_384;
export const MAX_REGEX_VALUES = 32;
