# Mailbox navigation, saved-login details and address availability

Date: 2026-10-22. Status: **IMPLEMENTED** from current active source. This revision supersedes the older separate mailbox-health banner, width-only folder-tab hiding, independent header expansion and inline saved-login expansion specifications.

## NAVFIX-001 — Refresh health belongs to the strip dock

`MailboxStripDock.MailboxStripId` includes `health`. MailboxView inserts it before all other categories whenever the selected inbox has `mailboxRefreshFailure` or meets the existing expired-inbox condition. The localized tab label distinguishes expiry from refresh failure and carries an attention dot. Its panel explains network/provider/unknown failure or expiry; nonexpiry failures expose Retry, disabled during loading or an outstanding retry. The explanatory panel retains polite live-status semantics. Saved mail remains readable. Recovery removes the category; normal fallback chooses another available category if Health was selected. Existing explicit dock selection/collapse remains respected. No second health banner is rendered above the mail list.

Evidence: `src/ui/views/mailbox/MailboxView.svelte`: stripTabs, retryMailboxRefresh, strip dock Health panel; `src/ui/blocks/mail/MailboxStripDock.svelte`.

## NAVFIX-002 — Display navigation where it is available

SidebarNav publishes `sidebarTabsVisible` only when its current destination has a nonempty, expanded submenu and the sidebar is not an icon rail. Shared Tabs with showInSidebar retain their named tab elements but explicitly hide the tablist. Mailbox's custom folder/label tab row is omitted under the same condition, including while searching. Closing the current submenu, collapsing the rail or removing the sidebar restores page controls. This avoids depending only on width, which previously hid Mailbox folder controls even when the rail had no submenu. Sidebar callbacks still select the same page state.

Evidence: `src/ui/components/composites/{Tabs.svelte,tabs-sidebar-store.ts}`, `src/ui/blocks/layout/SidebarNav.svelte`, `src/ui/views/mailbox/MailboxView.svelte`.

## NAVFIX-003 — Provider alternatives require a real failure

`evaluateProviderFailoverAfterRefresh` first verifies the requested inbox is still selected. A missing/deleted record or absent mailboxRefreshFailure clears the hint. It does not infer an outage from a generic API-root ping, opaque response, another instance's probe or stale ping cache. Configured alternative provider IDs exclude the current provider and demo. A recommended alternative must have health score at least40 and at least one recorded fetch/create success; this is historical evidence, not a fresh uptime guarantee.

After asynchronous ranking, check the selected inbox again and reread its failure state from the current address getter. A recovered inbox clears the hint; an obsolete inbox evaluation returns without replacing the new inbox's hint. Hints include addressId, failCount and a five-minute advisory throttle. AppLayout clears hints on selection mismatch or recovery. Other-provider actions/toasts require the existing otherProvidersOk condition. This does not add cross-provider inbox migration, guarantee alternatives are currently online, or encode Guerrilla Mail maintenance as a constant. No live provider outage was independently certified by these synthetic tests.

Evidence: `src/features/address/provider-failover.ts`, `src/ui/blocks/layout/AppLayout.svelte`: providerFailoverHint/evaluateProviderFailoverAfterRefresh.

## NAVFIX-004 — Full-page handoff retains Autofill and Organize tabs

AutofillView reports every local activeTab change to AppShell through AutofillSplitView, including page tabs, sidebar callbacks and identity/site credential shortcuts. Header, sidebar and Footer use AppLayout's same expansion handler. The handoff includes autofillTab and organizeTab alongside the existing route, address, selected-message snapshots and split metadata. The app consumer accepts only profiles/credentials/sites and tags/labels/filters, respectively. It increments the existing tab signal when restoring. Invalid values leave defaults intact. Existing management-tab/search restoration remains.

Expansion writes local state before opening a tab. Failure is logged and shown through the shared localized error toast. The transfer remains nontransactional and does not include every transient filter, selection, scroll position, all message tabs, or every locally owned tab in the entire application.

Evidence: `src/ui/blocks/layout/{Header,AppLayout,AppShell,AutofillSplitView}.svelte`, `src/ui/views/autofill/AutofillView.svelte`, `src/features/navigation/app-state-restore.ts`.

## NAVFIX-005 — Saved login details use a dialog

The account summary opens details when not selecting; during selection it continues toggling that row. A separate information button with aria-haspopup=dialog replaces the expansion chevron. At most one detailsLoginId is open. The domain is the dialog title and email/username is its subtitle. ModalDialog supplies body scrolling, focus trapping/restoration, close control and Escape handling. Locking the vault or removing the selected ID closes it.

Retained content order: related-message action; filled fields; name; email; phone; password/reentry warning; TOTP/static OTP; country; gender; birth date; PIN/postal; policy URLs/review controls. Missing values stay omitted. Profile fallback values, sensitive copy and optimistic review rollback remain unchanged. The unlocked password remains plain text, as it was in the expanded row. Opening Related messages closes credential details first. No new Fill action or credential editor is implied.

Evidence: `src/ui/views/autofill/SavedLoginsView.svelte`, `src/ui/components/composites/ModalDialog.svelte`.

## NAVFIX-006 — Revalidate the resolved signup inbox

Existing initial readiness guards exclude expired, archived, deleted, corrupt and addressless records. The final signup path additionally rereads addresses after resolving explicit/preferred/random/replacement mailboxes and after asynchronous generation, before touching even a learned email field. `isAutofillEmailAvailable` compares trimmed case-insensitive email values and applies the existing liveness predicate to matching records. A missing previously owned address is rejected. A deliberate external email can remain usable when no extension-owned record exists; a matching expired extension inbox cannot bypass the check by being explicitly requested. Corrupt list data fails closed.

Failure returns address_expired with no new field writes, credential creation or password copy in that branch. The in-page result feedback and extension-triggered signup action translate it to contentAutofill.addressExpired. Site email-domain exclusions are also checked before the learned email write. This is a local lifecycle check, not an online provider reachability probe. Existing saved-login replay intentionally precedes new-signup address generation and is not covered by the new final signup check; it retains the account's original email instead of silently replacing it.

Evidence: `src/entrypoints/content/{shared/address-liveness.ts,autofill/form-filler.ts}`, `src/features/address/address-actions.ts`.

## Inspection-only findings requested by the user

- **Popup address-selector padding:** current shared page inset is8px on both inline sides; Mailbox's selector card adds8px on all sides; the pill's inner row has4px horizontal and6px vertical padding, plus its1px border. Thus these are nested layers, not one universal inset. The bell is a sibling outside the pill with a4px flex gap. No selector-padding styles were changed for this request. Source: scroll-gutters.css, AppShell.svelte, MailboxView.svelte, AddressSelectorBar.svelte. Values are source declarations; no pixel-perfect universal visual certification is claimed.
- **Addresses filters:** provider, instance, auto-renew enabled, has tags and creation-age windows already exist; custom/expiry/unread/recent sorting is separate. Useful additions to discuss: refresh failures, expiring soon/no expiry, specific tag, with unread mail, and renewal retry state. No new filter was added.
- **Identities filters:** country, DOB interval and effective/preferred email already exist, alongside text search. Useful additions to discuss: used/unused in saved logins, default identity, domain hints and incomplete profile fields. No new filter was added.
- **Website logout:** no general website-session logout action was found. EmailService removes configured provider-auth/session cookies for its own inbox workflows; that is distinct from signing out of arbitrary websites. No site cookies, browser sessions or personal profiles were changed. Evidence: global src logout/logOut/signOut search and `src/utils/email/email-service.ts`: clearCookieAuth/clearSessionCookies.

## Acceptance and evidence boundaries

| Test                      | Contract                                                                                                                                                                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| provider-failover.test.ts | Healthy inbox has no switch warning; actual failure can offer an observed alternative; recovery during ranking prevents a stale hint; another inbox cannot replace the current hint                                                                                           |
| app-state-restore.test.ts | Every Autofill tab restores; Organize selection restores; malformed tab values are ignored; handoff consumed once                                                                                                                                                             |
| address-liveness.test.ts  | Final check rejects expired, removed and archived inboxes, handles casing, and distinguishes deliberate external email from an owned expired email                                                                                                                            |
| mailbox-navigation.e2e.ts | Custom Mailbox tabs stay hidden during sidebar search and return when its submenu is unavailable; Health is first/removes on recovery; saved-login dialog opens/closes; header expansion retains Saved logins; expanded sidebar replaces its tabs and icon rail restores them |

Browser-engine previews execute built target UI/background code through the repository's simulated extension API transport. They do not certify native Firefox/Safari extension installation, operating-system focus behavior or real provider uptime. Native Chromium loads the actual extension in a dedicated test profile with synthetic storage. Popup screenshots are captured at360×640; app navigation is checked at1440×900. The browser's native toolbar-popup container itself is not automated by these page-tab tests.

### Executed results

| Check                            | Verified result                                                                                                                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Typecheck                        | Zero errors and warnings                                                                                                                                                                                                                   |
| Complete isolated unit suite     | 3,573 passed, zero failures; 326 files, 19,701 assertions                                                                                                                                                                                  |
| Audit                            | 28/28 gates passed; remote repository branch protection remains outside this local audit's configured checks                                                                                                                               |
| Builds                           | Chrome, Firefox and Safari succeeded; freshness checks passed for all three. Existing >500kB shared-chunk warnings remain visible                                                                                                          |
| Native Chromium journeys         | 3/3 passed against the loaded extension                                                                                                                                                                                                    |
| Chromium/Firefox/WebKit previews | Identical three scenarios per engine: 9/9 passed, zero skips/flaky/failures; [retained coverage](evidence/mailbox-navigation/mirror-coverage.json)                                                                                         |
| Existing work preservation       | All918 staged paths retain the identical staged diff hash; tracked diffs outside this task's explicitly edited paths match the initial snapshot. No files were staged/committed, no branches changed, and no personal browser profile used |

Retained screenshots: [popup Health category](evidence/mailbox-navigation/mailbox-health-strip.png), [popup credential dialog](evidence/mailbox-navigation/saved-login-dialog.png), [wide Saved logins sidebar](evidence/mailbox-navigation/sidebar-saved-logins.png). These were inspected visually; claims about other viewport sizes, long credentials, all themes or all locales remain outside these captures.
