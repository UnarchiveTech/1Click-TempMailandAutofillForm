# Product requirements — current implementation

## Product identity and scope

1Click Temp Mail & Autofill is a local browser extension for disposable inboxes, verification codes/magic links, generated signup identities, and saved website credentials. Version at inspection:3.0.0. Popup, sidepanel and full app use one shared application. The extension developer maintains the client; configured mail providers host inboxes. Optional AI and WebDAV use the user's configured services. This is an observed product model, not a promise that providers accept every signup or retain mail forever.

Evidence: package.json; wxt.config.ts; active entrypoints; providers configuration; Onboarding; AppLayout/AppShell and feature controllers. [Functional Specification](Functional-Specification.md) indexes detailed flows. [Architecture](../03-architecture/Architecture.md) defines contexts and trust boundaries.

## Users and jobs

| User/job                           | Current capability                                                                           | Important limit                                                                              |
| ---------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Create a disposable signup address | Choose bundled/custom configured provider and supported domain/local part, receive/poll mail | Provider service/availability and site acceptance are external                               |
| Fill a signup consistently         | Identity+email+password generation/replay, field correction/review, local site learning      | Heuristic field/step detection; closed shadow roots/CAPTCHA require user involvement         |
| Retrieve an existing account       | Domain-grouped saved logins, search, linked inbox and Sites overview                         | Locked/undecryptable passwords and unavailable inboxes affect replay                         |
| Receive verification               | Local extraction, optional AI, code/link history and grouping, delivery/clipboard actions    | Extraction is not authenticity; email verification is separate from account-created evidence |
| Organize many inboxes/messages     | Tags, labels, saved filters, inbox/site rules, bulk operations and keyboard controls         | Rules and local storage are bounded; provider IDs are mailbox-scoped                         |
| Preserve local data                | Selective backup, encrypted cross-device restoration, WebDAV snapshot upload/download        | Unwrapped plain ciphertext remains device-bound; backup allowlist is not every storage key   |
| Understand activity/errors         | Bounded activity explorer/daily history, diagnostics, provider timing/storage information    | Some charts use bounded or synthetic fallback inputs; no fresh runtime validation here       |

## Product invariants

- RULE-PROD-001: A mailbox address, an identity, a saved account and a website profile are different records. Changing active mailbox must not relabel an unrelated saved website account.
- RULE-PROD-002: Stored messages and message-local state are scoped to their inbox; equal provider IDs elsewhere do not collide.
- RULE-PROD-003: Filling is not submission; submission is not proof of account creation; account creation is not proof of email confirmation.
- RULE-PROD-004: Provider capabilities come from declarative configuration. A declared optional schema field is not proof a runtime engine consumes it.
- RULE-PROD-005: External page content and email HTML are untrusted. Privileged reads/writes require sender/site/key checks; a page-visible gesture string cannot substitute for extension-owned authorization.
- RULE-PROD-006: Persist secret values encrypted where implemented; never expose real user secrets in reconstruction fixtures or generated documentation.
- RULE-PROD-007: Shared UI state, tokens and responsive fitting keep the three entrypoints aligned; platform capability differences remain explicit.

## Implemented feature groups

Mail provider/address lifecycle (FEAT-001–008), autofill/signup (009–013), backup/detection/verification history (014–018), mail/search/rules/libraries (019–025), identity/logins/activity/clipboard (026–029), WebMCP (030), appearance/settings/navigation/diagnostics/demo (031–036 in Functional Specification). IDs are stable within this specification set and should not be renumbered when gaps are resolved.

## Acceptance definition

Reconstruction must implement documented observable behavior, exact declared formats/defaults and active UI states. Build/test lanes must retain their stated distinction between native extension tests, engine adapters and scaffolds. It must use supplied locale/token/provider/asset catalogs without importing original source. For unverified details, request a decision or record the chosen deviation; never silently invent behavior and mark it current.

Not claimed: perfect security,100%browser parity,100%keyboard coverage, universal signup compatibility, external account verification, fresh test success, or successful blind reconstruction. Those require execution evidence absent from this documentation run.
