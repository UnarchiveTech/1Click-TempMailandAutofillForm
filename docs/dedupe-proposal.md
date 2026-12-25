# en.json duplicate-value key families - dedupe proposal

**Scope:** `src/locales/*.json` (8 locales), call sites across `src/ui/**`, `src/features/**`, `src/entrypoints/**`, fit budgets in `scripts/i18n-fit/i18n-fit-budgets.ts`.

**Method:** flattened all 2366 en keys, grouped by identical value (158 families / 391 keys), then tested each family for cross-locale agreement across all 8 locales. Call sites verified by search for the headline families. Audit only - no locale files were changed.

**Headline numbers:**

| class                                         | families | keys today | keys after |       net |
| --------------------------------------------- | -------: | ---------: | ---------: | --------: |
| Tier 1 - pure key moves (all 8 locales agree) |       50 |        122 |         50 |   **−72** |
| Tier 2 - divergent, decision-gated            |      105 |          - |          - | up to −60 |
| Load-bearing plural sets (never merge)        |        3 |         10 |         10 |         0 |

---

## Tier 1 - pure key moves (all 8 locales agree per family)

Merging changes **no visible text in any locale**. Execution is identical to the selectAll pass: re-point call sites → remove absorbed keys from all 8 locales → delete orphaned `FIT_BUDGETS` rows in the same commit (the strict fit gate fails on orphan budget keys) → run the gates.

Per-family survivor recommendation. ✅ = merge freely; ⚠️ = merge is safe today but the keys serve different contexts and could legitimately diverge later - decide consciously.

| en value                            | survivor                                      | absorbed                                                                                                                                                        | verdict                                                                                                    |
| ----------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Cancel                              | `common.cancel`                               | `contentAutofill.dryRunCancel`, `filtersManagement.cancel`, `keyboardShortcuts.cancel`, `labelManagement.cancel`, `mailProvider.cancel`, `tagManagement.cancel` | ✅ - 11 call sites / 6 files; delete the `keyboardShortcuts.cancel` budget row                             |
| Save                                | `common.save`                                 | `filtersManagement.save`, `inbox.saveAsFilter`, `labelManagement.save`, `mailProvider.save`, `tagManagement.save`                                               | ✅                                                                                                         |
| Reset                               | `common.reset`                                | `activity.reset`, `contentAutofill.resetFillShort`, `keyboardShortcuts.reset`, `settings.constantsReset`                                                        | ✅ - delete the `keyboardShortcuts.reset` budget row                                                       |
| Copy                                | `common.copy`                                 | `activity.copy`, `contentAutofill.waitForOtpCopy`                                                                                                               | ✅                                                                                                         |
| Refresh                             | `common.refresh`                              | `activity.refresh`, `diagnostics.perf.refresh`                                                                                                                  | ✅                                                                                                         |
| Date                                | `common.date` (new)                           | `activity.dateLabel`, `filters.date`, `inbox.viewOptions.sortByDate`                                                                                            | ✅ - requires adding `common.date` to 8 locales                                                            |
| Delete                              | `common.delete`                               | `inbox.emailActions.delete`, `labelManagement.delete`                                                                                                           | ✅ - delete the `inbox.emailActions.delete` budget row                                                     |
| Restore                             | `common.restore`                              | `inbox.emailActions.restore`, `settings.restoreAddress`                                                                                                         | ✅ - delete that budget row                                                                                |
| Archive                             | `common.archive`                              | `inbox.emailActions.archive`                                                                                                                                    | ✅ - delete that budget row                                                                                |
| Unarchive                           | `common.unarchive`                            | `inbox.emailActions.unarchive`                                                                                                                                  | ✅ - delete that budget row                                                                                |
| Confirm                             | `common.confirm`                              | `backup.stepConfirm`                                                                                                                                            | ✅                                                                                                         |
| Undo                                | `common.undo`                                 | `backup.undoImport`                                                                                                                                             | ✅                                                                                                         |
| Edit                                | `common.edit`                                 | `keyboardShortcuts.edit`                                                                                                                                        | ✅                                                                                                         |
| Add                                 | `common.add`                                  | `settings.addToBlocklist`                                                                                                                                       | ⚠️ blocklist context may later want "Add to blocklist"                                                     |
| Close                               | `common.close`                                | `productTour.skip`                                                                                                                                              | ⚠️ semantically a skip action                                                                              |
| No                                  | `common.no`                                   | `inbox.renewalStrip.dismiss`                                                                                                                                    | ⚠️ semantically a dismiss action                                                                           |
| OTP                                 | `common.otp` (new)                            | `contentAutofill.waitForOtpShort`, `inbox.otpLabel`, `loginInfo.otp`, `savedLoginInfo.otp`                                                                      | ✅ - content-script side needs `generate-background-locales` re-run                                        |
| Password                            | `common.password` (new)                       | `webdav.password`, `identities.password`, `savedLoginInfo.password`                                                                                             | ✅ - keep `savedLoginInfo.field_password` (dynamic `field_${field}` call site in GeneratedCredentialsView) |
| Gender                              | `common.gender` (new)                         | `identities.gender`, `savedLoginInfo.gender`                                                                                                                    | ✅ - keep `field_gender`                                                                                   |
| Date of birth                       | `common.dateOfBirth` (new)                    | `identities.dateOfBirth`, `savedLoginInfo.dateOfBirth`                                                                                                          | ✅ - keep `field_dateOfBirth`                                                                              |
| Phone                               | `common.phone` (new)                          | `savedLoginInfo.phone`                                                                                                                                          | ✅ - keep `field_phone`                                                                                    |
| Addresses                           | `nav.addresses`                               | `activity.addresses`, `preferences.storageAddresses`, `settings.exportCategoryAddresses`                                                                        | ⚠️ section titles in different views                                                                       |
| New address                         | `address.newMailAddress`                      | `activity.newAddress`                                                                                                                                           | ✅                                                                                                         |
| Hard Reset                          | `preferences.hardReset`                       | `activity.hardReset`                                                                                                                                            | ⚠️ chart label vs settings action                                                                          |
| Notification                        | `activity.notification`                       | `activity.eventToastNotification`                                                                                                                               | ✅ same-section double                                                                                     |
| Mailbox rules                       | `automation.mailboxRulesTitle`                | `backup.category.mailboxRules`                                                                                                                                  | ⚠️                                                                                                         |
| Add rule                            | `automation.ruleAdd`                          | `intelligence.ruleAdd`                                                                                                                                          | ✅ pending call-site check of which namespace is live                                                      |
| Clear all (rules)                   | `automation.ruleClearAll`                     | `intelligence.ruleClearAll`                                                                                                                                     | ✅ same                                                                                                    |
| No rules match your search          | `automation.ruleNoMatch`                      | `intelligence.ruleNoMatch`                                                                                                                                      | ✅ same                                                                                                    |
| Failed to copy OTP                  | `toasts.otpCopyFailed`                        | `contentAutofill.otpCopyFailed`                                                                                                                                 | ⚠️ crosses into the content-script graph - re-run `generate-background-locales`                            |
| Open Full App                       | `navigation.openFullApp`                      | `contextMenu.openFullApp`                                                                                                                                       | ⚠️ context-menu key lives in `src/locales/background/*.json`; regenerate                                   |
| (no subject)                        | `emailList.noSubject`                         | `addressView.noSubject`                                                                                                                                         | ✅                                                                                                         |
| Email domain                        | `inbox.emailDomain`                           | `addressView.changeDomain`                                                                                                                                      | ✅                                                                                                         |
| Domain updated from {from} to {to}. | `toasts.domainChanged`                        | `addressView.domainChanged`                                                                                                                                     | ✅                                                                                                         |
| OTP only                            | `inbox.filterPresetOtp`                       | `filtersManagement.otpOnly`                                                                                                                                     | ✅                                                                                                         |
| Copy link                           | `inbox.copyLink`                              | `inbox.copyMagicLink`                                                                                                                                           | ✅                                                                                                         |
| Download                            | `inbox.emailActions.download`                 | `inbox.emailActions.downloadShort`                                                                                                                              | ✅ - "short" variant is identical in all 8 locales; it never was shorter                                   |
| Save as filter                      | `inbox.saveAsFilterLabel`                     | `inbox.saveAsFilterAria`                                                                                                                                        | ✅ aria and label render the same string                                                                   |
| Voice search                        | `inbox.voiceSearch`                           | `inbox.voiceSearchTooltip`                                                                                                                                      | ✅                                                                                                         |
| Identity                            | `savedLoginInfo.identity`                     | `intelligence.ruleIdentityLabel`                                                                                                                                | ⚠️                                                                                                         |
| Keyboard Shortcuts                  | `keyboardShortcuts.title`                     | `preferences.keyboardShortcuts`                                                                                                                                 | ✅                                                                                                         |
| Mail Provider                       | `mailProvider.title`                          | `mailProvider.mailProvider`                                                                                                                                     | ✅ same-section double                                                                                     |
| Select at least one instance        | `mailProvider.minOneInstance`                 | `nav.minOneInstance`                                                                                                                                            | ⚠️                                                                                                         |
| 1 hour                              | `preferences.vaultTimeout1h`                  | `mailProvider.oneHour`                                                                                                                                          | ⚠️ dropdown options in two different selects                                                               |
| Customize Navigation Bar            | `settings.navbarOrderTitle`                   | `navbarOrder.title`                                                                                                                                             | ✅                                                                                                         |
| Master Password                     | `preferences.vaultMasterPassword`             | `savedLoginInfo.masterPasswordPlaceholder`                                                                                                                      | ⚠️ placeholder context                                                                                     |
| Rotate vault key                    | `settings.masterPasswordRotateTitle`          | `preferences.vaultRotateKey`                                                                                                                                    | ⚠️ title vs button                                                                                         |
| Standard (contrast)                 | `theme.contrastStandard`                      | `preferences.contrastStandard`                                                                                                                                  | ✅                                                                                                         |
| Verify with biometrics              | `settings.masterPasswordVerifyBiometricTitle` | `settings.masterPasswordVerifyBiometricButton`                                                                                                                  | ✅ en renders both identically                                                                             |

Count check: 12 families of 3-7 keys (46 keys) + 38 pairs (76 keys) = 122 keys → 50 survivors.

---

## Tier 2 - divergent families (105): three sub-classes

### (a) Correct grammar - do NOT merge

English repeats because English lacks the inflection; other locales don't. Merging degrades translations.

- `Search`: de verb "Suchen" (button) vs noun "Suche" (section) - textbook (a)
- `Loading...`: de "Laden…" (button) vs "Wird geladen…" (progress prose)
- `Fill`: de "Einfügen" (paste) vs "Ausfüllen" (fill a form)
- `Remove`: ja "解除" (unpair) vs "削除" (delete) - a real semantic split
- `Dismiss`: `settings.blockSuggestionsDismiss` uses "Descartar/Ignorer/Verwerfen" (discard) vs the others' "Cerrar/Fermer" (close)
- `Username`: fr "Identifiant" (login field) vs "Nom d'utilisateur"
- Legend/status pairs with number agreement: fr "Archivés"/"Archivé", es "Caducados"/"Caducado", "Expirés"/"Expiré"
- Rule verb vs participle pairs: de "stummschalten" vs "stummgeschaltet"
- `days`: `webdav.days` (prose "Tage/jours/días") vs `inbox.snoozeUnitDays` (unit tokens "Tg/j/d") - unit tokens are routable per the localization policy and must stay separate
- Drag-move titles: the Many form is a deliberately fuller question in ja/de/es ("非アクティブに移動しますか？")

### (b) Drift - normalize on a majority spelling (the real dedupe target)

English agrees; locales spell the same concept differently per section. Each family needs a glossary decision, ideally native-reviewed:

- "Expired" (6 keys): ar "منتهي" vs "منتهي الصلاحية"; es "Caducado" vs "Expirado" terminology split; th "หมดอายุแล้ว" vs "หมดอายุ"
- "Identities": ja "ID" vs "アイデンティティ" vs "プロフィール" - three different words for one nav concept
- "Provider": zh "提供商" vs "服务商"
- "Autofill": four-way ar/de/fr/th split
- "Live" / "Active" address-status keys: en agrees, seven locales split adjectives
- errors ↔ toasts sentence pairs with locale-level drift: "Export failed" (fr "Échec de l'exportation" vs "Échec de l'export"), "Failed to create address" (de word order), "Import failed" (fr, th)
- "OTP copied to clipboard": ar uses "رمز التحقق" in one copy and "OTP" in the other; fr "presse-papier" vs "presse-papiers"
- "Filter saved": ja "フィルタ" vs "フィルター" (katakana long-vowel standard)
- "Welcome to 1Click": spacing (ja/zh) and hamza (ar) variants - pure orthography
- "Never": ar "أبدًا" vs "أبداً"
- "Never merge" exception inside this class: `inbox.emailActions.selectAll` stays a deliberate compact variant of `common.selectAll` (de "Alle", fr "Tout", ja "すべて") with its own budget

Suspected translation bugs spotted by the scan (correctness pass, not dedupe): ar "محفز الأوامر" for Command palette ("catalyst of commands"; expected "لوحة الأوامر", which the third key already uses); th "ปาลเมตรคำสั่ง" likewise; de `backup.clearAll` "Löschen" (= delete) next to `common.clear` "Leeren" (= clear); de "Erscheinung" for Appearance where "Darstellung" is the established term.

### (c) Different concepts sharing an English string - do NOT merge

- "Live": `diagnostics.layoutLive` is a layout-mode name, not the address status
- "Active": chart-legend plural vs status adjective vs `common.active`
- "Other": gender option vs install type vs storage bucket
- "Preview": backup dry-run vs tag-management preview
- "General"/"Default"/"Storage Usage": section headers that happen to collide

---

## Load-bearing plural sets - never merge (3 families, 10 keys)

- `addressView.autoRenewalCount_{two,few,many,other}`
- `addressView.otpCount_{two,few,many,other}`
- `backup.summaryLogins` + `savedLoginInfo.domainLoginCount_other`

One key per count category is required by the plural rule (`pluralMessage` picks by count; `check-plural-keys` proves the pairs).

---

## Execution recipe (per batch)

1. Pick the survivor per family (table above).
2. Grep all call sites - including dynamic construction (`savedLoginInfo.field_${field}`) - and re-point them.
3. For survivors that are new `common.*` keys: add to `en.json` + 7 locales with the family's shared value.
4. Remove absorbed keys from all 8 locales.
5. Update `FIT_BUDGETS`: delete rows for absorbed keys; if a survivor has no row but an absorbed key did, carry the row over (keep the tighter budget when merging two).
6. If any absorbed/surviving key is used in the background or content graph, re-run `bun run generate-background-locales`.
7. Gates: `check-translations`, `check-unused-locales`, `check-locale-key-references` (never add baseline rows), `check-i18n-fit --strict`, `bun run check`, `bun run typecheck`.

Suggested batches: **1)** the 15 `common.*` survivors that already exist (Cancel/Save/Reset/Copy/Refresh/Delete/Restore/Archive/Unarchive/Confirm/Undo/Edit + the same-section doubles) - ~35 keys retired with near-zero risk; **2)** new-key families (Date/OTP/Password/Gender/DoB/Phone + `field_*` policy); **3)** emailActions/structural doubles + the errors↔toasts channel decision; **4)** Tier 2(b) after a glossary review.

## Future work the scan exposed

A plain value-equality scan misses **near-duplicates** that differ only by punctuation/whitespace - e.g. es `common.loading` "Cargando..." vs `storagePerformance.loading` "Cargando…" (ASCII dots vs ellipsis). A whitespace/punctuation-normalized second pass would catch these; a global ellipsis-typography decision should precede it.
