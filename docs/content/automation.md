# Automation

Automation is the rules hub - **Mailbox rules** that act on incoming messages, and **Site rules** that bind domains to an identity and a provider. Both tabs share one view: search, enable/disable in place, edit, duplicate, and guarded delete.

![Automation](/1click/screenshots/automation-light.png)

_Theme-aware screenshots - toggle light/system/dark in the header. Captured at 360×600 from the real unpacked build via `bun run docs:screenshots`._

## Mailbox rules

A mailbox rule inspects **sender**, **recipient**, **sender or recipient**, **subject**, **body**, or **anywhere** for a case-insensitive substring. Existing rules that previously searched both sender and recipient keep that behavior under its explicit name. Two optional allowlists narrow the match:

- **Sender allowlist** - full address (`a@x.com`), bare domain (`x.com`), or `@x.com`. Empty = no restriction.
- **Recipient allowlist** - only messages delivered to a listed inbox address or domain. Empty = every inbox.

Matching messages can then, in any combination:

- **Apply a label** - filed into your [Organize](/1click/mailbox/) label catalog.
- **Auto-archive the inbox** N days after the first match (`0` = off).
- **Silence notifications** - suppress ordinary OS mail alerts; verification delivery and separately enabled code-copy feedback remain available.
- **Auto-copy the newest OTP** - the code goes straight to your clipboard (and is still [auto-purged](/1click/settings/)).
- **Open forwarding draft** - open a prefilled `mailto:` compose for the configured recipient. You send it through your mail client.

Rules run in the background whenever new messages land. The first enabled match wins. Match counts and failed-action counts are separate; Diagnostics contains failure details. Automatic code copies use the configured verification-age limit and earlier detected expiry.

## Site rules

![Site rules](/1click/screenshots/automation-sites-light.png)

A site rule binds a **domain pattern**, such as `example.com` or `*.example.com`, to preferences. Include subdomains is enabled by default; turning it off restricts matching to the normalized host. The first enabled matching rule wins, and the arrows change its priority.

- A pinned **identity** - that site always fills from this profile instead of the Default.
- A preferred **provider** - used when inbox creation supplies the site and no explicit provider choice overrides it. Automatic creation can fail over when a provider fails.
- **Auto-archive** - the first successful autofill starts an N-day deadline. Repeated fills do not postpone it. Multiple rules keep separate deadlines for the same inbox; the earliest takes effect. Removing or disabling its rule cancels that deadline.

This is how "work sites get the work identity, throwaway forums get burners" stops being a manual habit.

## Managing rules

- The **FAB is contextual** - it opens the add-rule dialog for whichever tab is active.
- Open a rule to edit it in place (**upsert**, no delete-then-recreate); **duplicate** a rule to fork a variant.
- Keyboard: `E` edit · `D` duplicate · `Del` delete on the focused row; `/` focuses rule search (Gmail-style, captured before the global handler).
- **Delete asks first** - single deletes and per-tab _Clear all_ both go through a confirm dialog.
- Editing preserves a rule's enabled or disabled state. Match text, domain patterns, archive days and forwarding destinations are validated before saving.
- **Test rule** previews stored messages or a supplied website without applying actions and identifies an earlier rule that takes priority.

Each tab accepts up to 40 rules. Adding beyond the limit gives an error and preserves existing rules. Both rule families have their own backup category. Imported rules start disabled until reviewed; replacement imports cancel removed rules' pending archive schedules.
