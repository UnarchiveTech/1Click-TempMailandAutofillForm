# Product Context

Read this before changing or adding product behavior. It gives human contributors and coding agents one shared description of the extension's implemented capabilities and core product rules. Technical implementation belongs in [Architecture](ARCHITECTURE.md); setup and contribution workflow belong in [Contributing](../CONTRIBUTING.md).

## Purpose

AltBox (part of the 1Click extension lineup) helps people use disposable email addresses to sign up for websites, complete supported forms, receive verification messages, and find saved website logins later. It connects website autofill with provider-hosted inboxes; it is not itself a mail provider.

## Implemented capabilities

- **Addresses and inboxes:** create and manage disposable addresses across supported providers, use multiple inboxes, and handle provider-supported lifecycle actions such as renewal. Users can add supported custom provider instances.
- **First-run preparation:** while onboarding is open, prepare temporary inboxes for enabled provider instances. Only the selected provider's inbox is adopted when Create is clicked. Closing onboarding opens the empty mailbox for the current app session. Closing onboarding or importing cancels preparation; unused drafts are removed locally and discarded at the provider where its API supports deletion. Preparation does not guarantee a fixed network completion time.
- **Mail:** read and search messages, apply filters, tags and labels, create and save searches, use bulk actions, and automate incoming mail with mailbox rules. Mailbox labels can be edited from their context menu or Organize.
- **Address and organization shortcuts:** the address list exposes removable filters and display sorting without changing custom order. Address details can collapse lifecycle, delivery and sender statistics and open remembered sites even without a saved login. The per-address delivery trace reports the last check, last received message, last failed check and whether a verification code is currently awaited; a newer success clears an earlier failure. Organize searches tags (including linked addresses), labels, and saved-search criteria separately; usage counts open the linked addresses or messages across inboxes, including archived mail. Saved searches provide distinct Apply, Edit, Rename, and Delete actions.
- **Workspace tabs:** the mailbox split reading pane keeps opened messages and closable Settings, About and Activity pages in one tab strip for the current app session. Message tabs retain inbox ownership and scroll positions. Utility pages retain mounted drafts across tab switches; hidden Activity pages pause polling. Tabs support keyboard switching/closing and remain available across inbox switches and temporary pane collapse. Archive/delete actions close affected message tabs; closing the active tab selects a neighbour.
- **Attachment reputation:** optional VirusTotal hash lookups are off by default and require the user's API key. Only an explicit Check hash action acquires available attachment bytes locally and queries an existing SHA-256 report. No attachment is uploaded to VirusTotal; unknown files remain unknown. Keys are encrypted locally, and reports carry no safety guarantee.
- **Attachment library:** the Mailbox attachment-library button searches recorded attachment metadata across inboxes and archived messages by filename, sender, subject, inbox, or file type. Users can preview the locally stored source message and open downloads when the provider supplies a link. File contents and operating-system download history are not stored or indexed; deleted messages are excluded.
- **Signup autofill:** maintain reusable identities, fill supported website forms, generate passwords, and save logins associated with websites.
- **Signup progress:** track the exact newly saved login in its originating tab and frame. Account creation and email confirmation are separate states. Attempts resume across page loads for up to two hours; opening a fresh, matching confirmation link from the extension can associate its new tab with that attempt. Explicit visible confirmation updates the login and sends a notification when notifications are enabled. Generic welcome pages, redirects, arrival of mail, and saved-login replay do not establish email confirmation. Unrecognized or ambiguous page outcomes remain unconfirmed.
- **Related messages:** from an expanded saved login, open a chronological list of locally stored mail for its email and website, including archived mail. Matching uses sender domains or detected sign-in links; verification, receipt, and security categories are estimates. Source previews render plain text and do not contact the sender. Attachment and related-message previews replace the results within the same dialog; Back to results or Escape restores the filters, scroll position and focused result. Both libraries show removable active filters and distinguish an empty library from no matching results.
- **Clipboard privacy:** sensitive copy actions honor the existing Privacy delay or disable setting. A shared countdown shows scheduled clearing; an unverified clear remains a warning rather than a claim that the clipboard is empty. Settings → Privacy also offers an explicit **Clear clipboard now** action, available even when automatic clearing is disabled: it wipes on request, reports whether the result could be verified, and retires pending purge records once the clipboard is proven empty.
- **Shortcut discovery:** tap `?` for the complete shortcut sheet, or hold it to reveal contextual hints without moving keyboard focus. Releasing the key, using another shortcut, or leaving the window dismisses the hints.
- **Verification:** detect one-time codes and magic links in messages, then offer actions to fill a code or open a link on the relevant site. The Mailbox verification strip treats items as current for at most 30 minutes from receipt by default, or an earlier detected expiry. Settings → Verification allows a 1–1440 minute limit. Its inline history groups messages by address or website across locally stored inboxes, with recipients shown. Groups can collapse, and earlier/expired entries are available through Show earlier and expired items. Earlier messages remain available for manual access; an expired newer message does not promote an older item for the same inbox, website and verification type. This display limit does not guarantee acceptance by a website.
- **Site memory and controls:** find saved credentials by website, configure site rules, and manage available site-specific controls such as autofill access and page zoom. The Sites view shares the standard search controls and offers Copy email and Open inbox for linked addresses, alongside the saved-login action. Optional WebMCP features are available when the page and user settings support them.
- **Rejected email domains:** explicit signup rejections for extension-owned addresses are remembered locally for that exact website host for up to 90 days. New signup suggestions and address creation skip those domains, using alternate domains only when the provider declares them. Autofill → Sites lets users clear learned exclusions; saved-login replay keeps the original account email.
- **Extension management:** configure appearance, navigation, providers, notifications and shortcuts; inspect activity, diagnostics and storage; protect or manage local data; import/export backups and configure WebDAV sync. The manual detection rescan includes locally archived mail and replaces invalid cached OTP/magic-link results.
- **Activity exploration:** search the latest 100 detailed events by action, website, address, provider or recorded text, with action/address/failure and local-date filters. Daily action and failure counts retain up to 90 days without storing additional message details or codes. The first migration can summarize only the detailed entries still available; the page shows that coverage start. Daily totals use the date range but include all actions, independently of the detailed-entry filters. Chart day, hour, category and website actions filter the detailed timeline. Events link to available inboxes, messages, website logins and Diagnostics; unavailable records report a visible error. Users can hide and reorder chart cards, restore defaults, and keep those preferences across sessions. Reset clears events and daily totals, while retaining dashboard preferences.
- **Access surfaces:** use the shared extension experience in the browser popup, side panel, or full app window where supported. Autofill and verification actions can also appear on the website being used.
- **Dialog density:** dialogs use compact headings and spacing in narrow or short windows, including the popup and side panel. Roomier dialogs in the full app expand only when their own width and the available height allow it. Body text, control targets, and responsive button fitting retain their existing sizes and behavior.
- **About actions:** access the product tour, external demo, website, documentation, browser store, source repositories, Diagnostics, and issue reporting in that order. Keyboard shortcuts are separate. The Source Code dialog links to GitHub; GitLab, Codeberg and Gitee are marked coming soon until their repository URLs are available.
- **Website demo build:** `build:web-demo` packages the current extension UI, background handlers and content runtime alongside sample signup and sign-in pages. The demo worker provisions a real temporary inbox and sends verification email through Brevo. The Cloudflare Pages workflow deploys verified builds when hosting credentials are configured. Demo clipboard actions remain inside the demo. See [Web demo](WEB_DEMO.md).

## Extension modes

Fresh installs start in Minimal. Address creation and switching, mailbox search and message actions, manual verification, sharing, and backup and restore are available in this mode. The mailbox links to Extended features after an address exists. Settings → General lets users switch at any time, free of charge.

Extended starts with Autofill, Organize, Activity, Automation, and advanced settings selected. Each can be turned off independently. Switching modes retains addresses, messages, saved logins, rules, and feature choices. Pending automation jobs keep their original deadlines and can run when Automation resumes. Website autofill has a separate browser permission prompt. Existing installs without a mode keep the Extended layout and may need to grant website access in Settings.

## Core product model

The Mailbox floating row groups Search, Filter, Layout, and the bell. The bell
opens or closes the tabbed notification dock below the row. The dock starts
closed until opened, remembers its visibility, and restores the selected tab
when reopened in the current mailbox view.
The Autofill panel combines filling with an identity dropdown and a shortcut to
create an identity. Message links use favicon/letter avatars and separate known
social-media destinations from other website links in the same dialog. Archived
inboxes expose the renewal toggle when their provider declares renewal support;
enabling it uses the existing archive-disposition prompt, without a Settings detour.
Its verification controls browse codes and magic links explicitly, retain the
selected item when new mail arrives, and open grouped history from the position
indicator. Copying a code shows a copy icon and a brief success check; earlier and
expired items remain marked.

| Concept          | Meaning                                                         | Product rule                                                               |
| ---------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **Address**      | A disposable email address and its provider-hosted inbox.       | It is separate from the profile used to fill a form.                       |
| **Identity**     | Reusable profile information for autofill.                      | It can be reused across addresses and websites.                            |
| **Site**         | A website/domain context for site behavior and saved logins.    | It is independent of the inbox used during signup.                         |
| **Credential**   | A saved website login, such as username and generated password. | Credentials are grouped by site, not by address.                           |
| **Mailbox rule** | Automation applied to incoming messages.                        | It acts on mail and remains distinct from site rules.                      |
| **Site rule**    | Remembered behavior applied in a website context.               | It acts on site/autofill behavior and remains distinct from mailbox rules. |

## Automation rule behavior

- Both lists use explicit order. A matching rule stops processing unless you enable **Continue to lower rules**. Mailbox labels combine across matches, while the highest rule that sets a notification mode or forwarding destination takes priority. Site rules use the highest match that sets each preference. Mailbox rules can combine text conditions, text exceptions, and a detected message type.
- Editing a disabled rule keeps it disabled. Each list accepts up to 40 rules; adding beyond capacity fails visibly without evicting an existing rule. Oversized older lists remain editable and can be reduced safely.
- Archive deadlines start at the first matching mail or successful autofill. Repeated matches do not postpone them. Separate rules retain their own deadlines for a shared inbox, and the earliest deadline takes effect. Clearing, deleting or disabling a rule removes its contribution; changing a site's domain scope cancels its old schedule.
- “Open forwarding draft” opens the configured mail client with a prefilled message; the extension does not send mail automatically. Matches and failed actions are reported separately. Automatic rule OTP copies honor the configured verification-age limit and earlier detected expiry.
- Test rule previews locally stored messages or a supplied website domain. Apply to stored mail previews the selected mailbox rule against the current order, then lets you apply its label or schedule an inbox archive. Both the mailbox context menu and the message reader open a rule editor prefilled with the sender and recipient.
- After a verification code is copied or filled, a mailbox rule can keep the message and inbox, archive the exact message, or start the mailbox archive timer. Site rules can disable OTP autofill and prefer a saved or new address during form filling. Site notification rules apply to inboxes associated with a single website and yield to an explicit mailbox notification mode.
- Activity lists matched mailbox rules and actions, including a link to a sampled message and its inbox. Site archive events link to the website and inbox.
- Mailbox rules and Site rules are separate backup categories. Imported rules start disabled for review; importing a replacement reconciles pending schedules, and over-capacity imports fail without discarding rules.

The typical flow is: create an address, choose an identity, complete a website form, receive and use a verification code or link, then retrieve the site's saved credential later. Keep those entities separate when changing storage, matching, or UI behavior.

## Data and privacy boundaries

Page-aware features inspect form structure and relevant fields to support autofill and verification. The extension does not collect browsing history or send page content as telemetry. Address and message operations communicate with the configured mail provider. Optional AI OTP analysis and WebDAV backup use endpoints the user configures. See the README's [data collection and privacy disclosure](../README.md#data-collection--privacy-disclosure) for the current details.

## Documentation rule

Document capabilities that are implemented. If a feature is only described in a plan, label it **Proposed** and describe the intended behavior; do not present it as available or assign a delivery timeline unless one is explicitly requested.
