# ADR-001 — Observed architecture decisions

Status: **Observed implementation**, not a retrospective claim about the original authors' deliberations. Evidence is supplied per row. Alternatives below explain reconstruction implications only; they are not proposed redesigns.

| Decision ID | Active decision and evidence                                                               | Consequence to reproduce                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| DEC-001     | WXT MV3/Svelte5 shared AppLayout across popup/sidepanel/app (`wxt.config.ts`, entrypoints) | One feature/state model with context-sensitive chrome; don't fork three apps                                          |
| DEC-002     | JSONC provider DSL (`config/providers.jsonc`, email-service/email-fetcher)                 | Endpoint/capability changes remain data-driven; actual consumed schema subset distinguished                           |
| DEC-003     | Stable ID-keyed physical mail bags with logical address adapter (`storage-keys.ts`)        | Preserve alias migration, inbox ID collisions, index/metadata coupling and overflow                                   |
| DEC-004     | Background-owned privileged handlers and domain/key allowlists                             | Content/page contexts cannot become storage or secret authority                                                       |
| DEC-005     | Password-derived Argon2id wrapper around random AES master key                             | Mode/key availability and rekey differ from hashing each record with a password                                       |
| DEC-006     | Sanitized mail HTML in shadow DOM with parsed CSS                                          | Shadow root scopes styles but is not an execution/security sanitizer by itself                                        |
| DEC-007     | Bounded local algorithm plus opt-in OpenAI-compatible extraction                           | No hosted application AI service; local fallback/config/cache semantics remain explicit                               |
| DEC-008     | Split content gate/runtime and lazily imported UI views                                    | Frame triage avoids irrelevant heavy script; UI handles import on first consumption, retaining loading/error fallback |
| DEC-009     | Shared row/control surfaces, avatar tiers and responsive button fitter                     | Recreate exact token/state/measurement contracts, not generic “Material-like” substitutions                           |
| DEC-010     | WebMCP page registration separated from isolated bridge/background                         | Page-visible data remains untrusted; authorization/gesture stays privileged                                           |
| DEC-011     | Snapshot file/WebDAV backup, not a per-record sync engine                                  | Keep merge/replace and device-key migration rather than invent server conflict resolution                             |
| DEC-012     | Native Chrome vs engine-mirror tests vs Safari scaffold are separate lanes                 | Engine pass is not proof installed Firefox/Safari APIs behave identically                                             |

## Unresolved decisions

Current-code discrepancies (biometric salt, direct autofill review differences, chart fallback samples, label undo) are recorded in [Documentation Gaps](../05-traceability/Documentation-Gaps.md). A reconstruction that repairs them is a deliberate behavior deviation and should record a new decision rather than claim exact parity.
