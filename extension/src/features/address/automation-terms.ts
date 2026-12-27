/** Comma-delimited alternatives, opt-in for message rules to preserve literal matches. */
export function automationTerms(text: string): string[] {
  return [
    ...new Set(
      text
        .split(',')
        .map((term) => term.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
}

export function containsAutomationTerm(text: string, terms: readonly string[]): boolean {
  const normalized = text.toLowerCase();
  return terms.some((term) => normalized.includes(term));
}
