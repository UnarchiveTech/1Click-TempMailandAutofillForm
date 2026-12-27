# Mailbox

The mailbox keeps temporary addresses and their messages together - one address, one thread list, one reader. The active address loads first; background refresh keeps the rest current via alarms.

![Mailbox overview](/1click/screenshots/mailbox-overview-light.png)

_Theme-aware screenshots - toggle light/system/dark in the header. Captured at 360×600 from the real unpacked build via `bun run docs:screenshots`._

## Address lifecycle

Every address is `live` → `expired` → optionally `archived` / `deleted`. You control the transition.

- **Live** - green pill with countdown and a ring progress (`remaining / total × 100`). Renewable providers show _Auto-renew in …_ vs _Expires in …_. The pill is optical-centered (Canvas ink metrics) so Thai/Arabic/CJK sit centered, RTL mirrored, and gaps align via `getTotalLength`/`getPointAtLength`.
- **Auto-renew** - per-inbox toggle in the account bar and address sheet. When on, background renewals fire inside an adaptive pre-expiry window with exponential backoff on failure.
- **Expired** - red pill with _Expired … ago_. Still readable until the provider purges or your retention window clears it.
- **Archived / Deleted** - moved out of live counts, bulk-selectable, restorable, and pruned by the orphan-bag quota reclaimer.

> Provider JSON (`src/config/providers.jsonc`) drives `multiDomain`, `expiry.renewable`, `customEmail.supported` - no hardcoded provider logic.

## Multiple addresses

The Addresses hub lists every inbox with its own countdown, unread badge, and tags - switch active, archive, restore, or bulk-select from one place.

![Addresses](/1click/screenshots/addresses-light.png)

## Address detail

Opening an address shows its recent mail plus collapsible cards for lifecycle, delivery, sender activity, and saved-login usage. The **delivery trace** answers "why hasn't the mail arrived?": the last check, the last message received, the last failed check, and whether the current page is waiting for a verification code. It keeps the newest 12 checks per address for 24 hours, entirely on your device; a later successful check clears an earlier failure.

## Reading messages

Tap a row to open the reader: sender, OTP copy badge, magic-link buttons, and the sanitized body.

![Mailbox detail](/1click/screenshots/mailbox-detail-light.png)

- **List → detail split**: compact (<800px) stacks, 800-1279px vertical split, ≥1280px horizontal split with a draggable divider (persisted to storage).
- **Sanitized HTML** - DOMPurify strips scripts/event attrs, quarantines in an open shadow root so email CSS can't restyle the extension; light-background emails are luminance-neutralized in dark mode.
- **Magic links & OTPs** - local regex by default (redacted, cached); opt-in AI mode sends _only_ subject+body to your OpenAI-compatible endpoint.
- **Attachments** and **offline fallback** - when the server copy expires, the locally cached body is shown.

## Organize

![Organize](/1click/screenshots/organize-light.png)

- **Tags & labels** - colored tags per address, `TagDialog` + marquee/drag multi-select for bulk tag/archive/delete/renew.

![Labels](/1click/screenshots/organize-labels-light.png)

- **Filters** - saved include/exclude rules on sender/recipient/subject/OTP/attachments.

![Saved searches](/1click/screenshots/organize-filters-light.png)

- **Search & bulk** - `SearchFilterHeader` with multi-select integrity; bulk actions apply to _all_ selected ids.
- **Export** - per-address `.eml`/CSV, respect retention (`0 = keep forever`).

## Edge cases worth knowing

- `0` retention means **never delete** (previously clamped to 1 day - fixed).
- Expired providers that support renewal keep the countdown ring at `100%` when auto-extend is on.
- Notifications can be snoozed per-address; the bell reads `notificationSnoozeByAddress` from storage.
- The address pill handles `multiDomain` cycling (`getDomainStorageKey`) and live-count `+N` badges.
