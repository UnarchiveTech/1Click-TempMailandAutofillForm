# Architecture

## ARCH-001 — Execution contexts

```mermaid
flowchart TD
    Popup[popup.html 360×600] --> Layout[Shared AppLayout]
    Side[sidepanel.html] --> Layout
    App[app.html] --> Layout
    Layout --> Shell[AppShell / responsive splits / chrome]
    Shell --> Views[Lazy feature views]
    Views --> Features[Feature controllers and actions]
    Features --> Storage[Typed storage / locks / crypto]
    Features --> Messages[Runtime messages]
    Messages --> BG[Background handlers]
    BG --> Providers[Config-driven provider DSL]
    BG --> Alarms[Polling / expiry / cleanup deadlines]
    Gate[Static all-frame content gate] -->|ensureContentRuntime| BG
    BG -->|programmatic injection| Runtime[Heavy autofill / OTP runtime]
    Runtime --> Messages
    Page[Main-world WebMCP script] --> Bridge[Isolated bridge]
    Bridge --> Messages
```

Each popup/sidepanel/app document has its own component/store/module cache. All share extension storage and background messaging. UI entry scripts normalize window.browser/window.chrome to the available object then mount Svelte at #app. They import the shared stylesheet. The initial translation load shows AppLoadingSkeleton before AppLayout. Once a dictionary has become ready, each shell latches initialLocaleReady=true and keeps AppLayout mounted through later dictionary loads; changing language must preserve the current page, dialogs and drafts. This corrects the earlier loading-driven remount (FIX-019; [browser execution report](../05-traceability/Browser-E2E-Validation.md)). Popup wrapper is360×600 with overflow hidden; app/sidepanel fill their host viewport.

ManifestV3 background owns privileged handlers, alarms, provider coordination, toolbar state, commands and startup initialization. Browser target differences are handled through WXT browser facade plus feature-detected platform APIs where necessary. There is no separate server application implementing the external provider service.

Evidence: WXT config; entrypoint files; background index; AppLayout/AppShell; feature imports captured in [repository inventory](../05-traceability/evidence/repository-inventory.json).

## ARCH-002 — Feature/module boundaries

| Boundary                      | Responsibility                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| UI components                 | Render controls/states, accessibility, callbacks, per-instance local interaction                               |
| Views                         | Compose feature surfaces, local searches/editors/selection, delegate mutations                                 |
| Layout/controllers            | Cross-view navigation, shared selected mailbox/details, responsive chrome, dialogs                             |
| Address feature/background    | Create/archive/delete/renew, fetch/ingest/local history, filters/rules/verification                            |
| Intelligence                  | Site memory/rules, provider health, identity routing, field maps, signup/wizard progress, rejected domains     |
| Identity/login feature        | Profile/login CRUD, password resolution, health, related-message association                                   |
| Settings/backup               | Preferences, import/export, encryption envelope, WebDAV, diagnostics                                           |
| Storage/security utilities    | Normalized persistence, shared lock/retry/undo protocols, cryptography and URL boundary                        |
| Content runtime               | Form discovery/scoring/fill, injected controls, review/destination warning, OTP attachment/outcome observation |
| WebMCP page/bridge/background | Capability registration, untrusted page transport, privileged scoped tools                                     |
| Scripts/tests                 | Build/generation/policy checks, deterministic runtime/component/browser verification                           |

The repository is not a strict dependency-clean layering: for example the generic DSL fetcher imports background ingestion/detection/analytics helpers, and UI feature actions can read/write storage directly under defined locks. Preserve actual ownership and side effects; do not replace this with an invented “all writes only through a server” architecture.

## ARCH-003 — Data flow

Create request → runtime authorization → provider selection/failover → DSL HTTP → normalized Address → locked encrypted persistence → active ID/storage events → view projection and autofill refresh.

Polling deadline → prioritized live inboxes → configured message fetch/mapping/detection → locked ingestion/dedup/caps → metadata/latestOTP/activity/rule/notification effects → storage changes and scoped content broadcasts → mailbox/verification UI.

Autofill user action → page-specific form/identity/site decisions → review/permission/credential resolution → native input/event updates → saved login/session/attempt/site-memory updates → visible outcome observation and later email-confirmation provenance. [Signup State and Routing](Signup-State-and-Routing.md) and [Host Autofill Controls](../02-interface/Host-Autofill-Controls.md) specify the traced branches; direct runtime/replay paths do not all share the same review/tracking sequence. No blanket guarantee that every website can be filled is implied.

Backup export/import is local structured-data transformation plus optional password encryption and user-configured WebDAV. Remote HTML always crosses explicit sanitizer before rendering; a shadow root is a presentation scope, not an authorization mechanism.

## ARCH-004 — Code splitting and lifetimes

Heavy views are lazy-loaded. Static content gate runs document_end on allURLs/allFrames and looks for auth forms, including shadow DOM; it asks the background to inject the unlisted heavy runtime when relevant. Empty frames still parse the small gate, not the full autofill code. Gate mutation debounce50ms, up to4startup retries with1/2/4/8s delays. The top frame probes shadow/form surfaces and signup evidence **every8seconds until the gate stops**, not only during an initial eight-second window. Child frames retain mutation/focus triggers without that permanent interval. Pagehide cleans listeners/observers/timers. Top-frame signup outcome watcher can run without heavy runtime when page-scanning privacy allows.

WebMCP bridge is separate top-frame document_start, injecting a declared public main-world resource. User-agent spoof content path is also separate. A no-op unlisted entrypoint file exists; do not invent feature work for its empty body.

Cache bounds/invalidation are owner-specific: retained read promises use settlement-based timers, pending tasks have no universal timeout, and named mutex registrations remain for module lifetime. Local locks/queues are not persistent. [Concurrency and Storage Primitives](Concurrency-and-Storage-Primitives.md) specifies these distinctions. Browser suspend/restart rederives one-shot alarm state from storage and immediate startup checks. [Runtime surfaces](../01-product/Runtime-Surfaces.md), [handler contracts](Runtime-Handler-Contracts.md), [notification delivery](Notification-Delivery.md) and [web demo](../04-engineering/Web-Demo-Specification.md) define the reviewed native/platform/adapter behavior. Remaining source coverage is tracked separately in the semantic ledger.

## ARCH-005 — Reconstruction map

Deadline details: [Polling and Expiry Scheduling](Polling-and-Expiry-Scheduling.md) separates email-poll retries from renewal retries, specifies exact event choice and registration behavior, and records eligibility, timestamp and retry-window discrepancies. Browser-requested alarm deadlines are not proof of exact wake precision.

Read [Technical Specification](../04-engineering/Technical-Specification.md) for stack/build, [Data Models](Data-Models.md) for schemas, [State Management](State-Management.md) for ownership/concurrency, [API Specification](API-Specification.md) for transports, [Security](Security-Specification.md) for trust boundaries. Shared UI contracts live in [Design System](../02-interface/Design-System.md) and the complete extracted [Component Inventory](../05-traceability/Component-Inventory.md).

The [gap ledger](../05-traceability/Documentation-Gaps.md) is part of the reconstruction specification and must accompany any handoff; its implemented limitations and unverified evidence must not be omitted from completeness claims. The [completion audit](../05-traceability/Completeness-Audit.md) distinguishes source-review closure from independent reconstruction/native validation.
