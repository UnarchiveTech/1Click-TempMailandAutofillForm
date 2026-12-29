# ICU Pluralization Evaluation - should we replace the two-way `one`/`other` split?

**Verdict: not yet.** The runtime capability is proven (this document includes the
evidence), but adoption today would not survive our own gates, and the current pain
it would fix is concentrated in Arabic. Recommended path: a pilot in the `storagePerformance`
counters only, after two small gate changes - or stay on the two-way split, which the
CLDR itself sanctions for `es`/`fr`/`de`/`ja`/`zh`/`th`.

---

## 1. The current mechanism (what we'd replace)

`src/utils/i18n/i18n-plural.ts` picks one of two dictionary keys by count:

- `oneKey` when `n === 1`, `otherKey` otherwise - the same two-way split the English
  source of truth draws.
- Call sites pass **literal pairs** (`{ oneKey: '…', otherKey: '…' }`) so scanners can
  see both halves.
- Three gates make the convention checkable:
  - `check-plural-keys` - pairs are static, complete, distinct, `<oneKey>Plural`-spelled,
    slot-identical, and no `<key>Plural` in `en.json` is left unpaired.
  - `check-locale-key-references` - both halves exist as keys (the `*Key:` property
    names put them in translation-key positions).
  - `tests/unit/utils/i18n/i18n-plural.test.ts` - every pair is rendered through the real
    dictionaries in all eight locales, so a plural that no count reaches fails the suite.
- Locales with no singular/plural distinction (`ja`, `zh`, `th`) repeat the value in both
  halves - cheap, correct, and reviewed like any other translation.

Coverage today: 11 pairs / 14 call sites (bulk archive/unarchive/delete toasts, provider
counter messages, storage-performance rows).

## 2. Runtime capability - verified, not assumed

Evidence from a live spike through the project's real formatter
(`svelte-i18n ^4.0.1` → `intl-messageformat`, under Bun):

- **Bun's `Intl.PluralRules('ar')` is fully CLDR-correct**: `0→zero`, `1→one`, `2→two`,
  `6→few`, `11→many`, `15→many`, `100→other`, `102→other`, `110→few`.
- **The engine accepts ICU syntax end to end.** A dictionary value written as
  `{n, plural, one {# email archived} other {# emails archived}}` renders correctly at
  n=1 and n=5; Arabic with all six arms renders `zero→"لا رسائل"`, `two→"رسالتان"`,
  `many→"11 رسالة"`, `few→"6 رسائل"`.
- **`#` substitutes the number**; `=0 {…}` exact-match arms work ("nothing archived" at 0).

### The failure mode that decides everything

A count whose plural **category the message does not declare** is the hazard the two-way
selector cannot have (its selector only ever names keys the dictionary carries). Measured:

| Message arms   | Locale | n   | Result                                     |
| -------------- | ------ | --- | ------------------------------------------ |
| `one`, `other` | ar     | 0   | **"0 emails archived"** - falls to `other` |
| `one`, `other` | ar     | 2   | "2 emails archived" - falls to `other`     |

No throw, no raw-ICU leak, graceful `other` fallback. But note what that fallback _means_:
a `fr` translator writing only `one`/`other` arms for a string that Arabic renders with
`zero`/`two`/`few`/`many` produces grammatically wrong Arabic at most counts - silently,
in every locale whose arms were translated generously rather than linguistically.

## 3. Exposure audit - where the two-way assumptions are wired in

| Surface                   | File                                              | Coupling                                          | ICU impact                                                                                         |
| ------------------------- | ------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Content-script i18n       | `src/utils/i18n/content-i18n.ts`                  | `interpolate()` is a plain `{name}` regex replace | ICU braces survive untouched → **raw syntax would print to host pages**                            |
| Background sync fallbacks | `i18n-background.js` (generated `SYNC_FALLBACKS`) | same regex family                                 | same leak risk on any sync path                                                                    |
| Translation completeness  | `scripts/check-translations.ts`                   | `INTERPOLATION_RE = /\{(\w+)\}/g`                 | `plural`/`one`/`other`/`#` tokenize as "slots" → **en↔locale parity false positives** until taught |
| Plural-pair gate          | `scripts/check-plural-keys.ts`                    | keys + slot-identity                              | would need a second message _form_ to recognize                                                    |
| Render test               | `tests/unit/utils/i18n/i18n-plural.test.ts`            | flatten + `fill()` regex                          | counts braces as literal `{slots}`                                                                 |

None of these break for the **existing** 11 pairs - they break the moment an ICU message
enters a dictionary. That is the migration cost: not the call sites (the engine already
accepts both forms), but the gates and the two non-svelte-i18n renderers.

## 4. What each locale actually gains (CLDR cardinal categories)

| Locale       | Categories                       | Two-way split cost today                                                                            | ICU gain                                                                  |
| ------------ | -------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **ar**       | zero, one, two, few, many, other | **Real**: "0 رسالة"/"2 رسالة" read wrong; the dual form (`رسالتان`, exactly two) is unrepresentable | Fully correct nouns for every count; exact-zero arms ("لا رسائل") for free |
| es           | one, many (n≠1)                  | Near-zero: `many` is just the plural                                                                | Marginal                                                                  |
| fr           | one, many (n≥1_000_000, …)       | Near-zero; the "1000 e-mails" nuance lives in `many`, hardly reachable in this app                  | Marginal                                                                  |
| de           | one, other                       | Zero                                                                                                | None                                                                      |
| ja / zh / th | other only                       | Zero (halves already duplicated)                                                                    | None                                                                      |

So the entire benefit is Arabic correctness - six categories where we ship one - plus
cosmetic exact-zero strings everywhere.

## 5. Options

### A. Status quo (two-way pairs)

Zero work; CLDR-sanctioned for six of eight locales; Arabic reads acceptably wrong at
zero/two/few counts. All gates, tests and both fallback renderers keep working unchanged.

### B. Pilot: ICU in the `storagePerformance` counters only (recommended if we proceed)

The 4-counter view already carries slots (`{size}`, `{domain}`), has a single consumer
file, and no background/content/tSync exposure. Steps: extend `check-translations`'s slot
extractor to ignore `plural,`, `one {`, `other {`, `=N {` and `#`; add an arm-parity rule
(every locale declares the same category set for a key - this is what keeps the silent
`other` fallback from shipping wrong Arabic); extend the render test to sweep ar counts
0/1/2/6/11/100 through every ICU key; keep `pluralMessage` as the call-site API (it stays
correct - `one`/`other` arms are valid ICU). No background/content string may adopt ICU
until `content-i18n`'s `interpolate()` learns to leave `{n, plural, …}` handling to the
engine or rejects it loudly.

### C. Full migration

Everything in B, plus: `content-i18n` + background `SYNC_FALLBACKS` must route ICU
messages through the async engine or hard-fail; the two-way `*Key:`/`*KeyPlural`
convention is retired (all 11 pairs re-keyed, `check-plural-keys` rewritten as an
arm-parity checker); every locale re-translated per category. Highest quality ceiling,
largest blast radius, and it buys nothing for six locales that the two-way split already
serves.

## 6. Recommendation

1. **Keep the two-way split for all background, content-script and toast surfaces** -
   the fallback-renderer coupling is real and the Arabic exposure there is small.
2. **If Arabic quality matters now, run Option B** as a contained pilot; its gate changes
   (slot-regex exemption + arm-parity) are prerequisites for any future Option C anyway.
3. **Do not** hand-translate six-arm Arabic for strings whose counts are small integers
   in practice (selection toasts rarely exceed a dozen) - the `few`/`many` distinction
   barely fires; a correct `zero`/`one`/`two` + `other` subset covers the realistic range.

## 7. Spike artifact

The evidence in §2 came from `scripts/icu-plural-spike.ts` (one-off; it only renders
strings through the real formatter - delete after the decision, or keep as the
executable proof of §2).
