# User stories and acceptance map

Stories express observed product flows; they are not a backlog of invented features. Preconditions and exact business rules belong to linked functional contracts. IDs remain stable when acceptance is refined.

| Story  | As a user, I can…                                                        | Preconditions / important failure                                | Acceptance references                                             |
| ------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| US-001 | choose a language/provider and create my first inbox                     | enabled provider chosen; preparation may fail/expire             | AC-LIFE-001–014 in [Lifecycle](Provider-and-Address-Lifecycle.md) |
| US-002 | create more addresses without losing current inbox state                 | provider capability/duplicate constraints                        | Lifecycle creation/adoption rules                                 |
| US-003 | distinguish live, expiring, archived and failed-renewal inboxes          | provider timing known; unknown metadata not invented             | Lifecycle status/retry cases                                      |
| US-004 | archive/delete/restore chosen records with accurate scope                | live storage may differ from selection snapshot                  | Lifecycle and AC-MAIL-007                                         |
| US-005 | preview identity/address and unusual submit destination                  | on-page review path; direct-message path differs                 | AC-AF-003–005                                                     |
| US-006 | fill available signup fields without overwriting unrelated login fields  | heuristic compatible form; no pending CAPTCHA                    | AC-AF-001–002,010                                                 |
| US-007 | replace a taken username while retaining password/email                  | associated rejection and recent pending credential               | AC-AF-011–013                                                     |
| US-008 | distinguish filled/signup-created/email-confirmed account                | valid submitted attempt and new visible evidence                 | AC-AF-007–009                                                     |
| US-009 | find a code without an older expired code reappearing                    | valid receipt and max-age preference                             | AC-DETECT-004                                                     |
| US-010 | search across loaded inboxes and act on all matching selections          | structured query scope and mailbox ID isolation                  | AC-MAIL-004–008                                                   |
| US-011 | save/reuse filter criteria, tags and labels                              | valid names, persistence success                                 | INT-006; RULE-012                                                 |
| US-012 | automate labeling/silence/archive/OTP copying or open a forwarding draft | enabled first matching rule; fresh code; action failure possible | AC-RULE-001–003                                                   |
| US-013 | find an attachment by filename/sender/type                               | provider supplied metadata; no OS download indexing              | AC-LIB-001                                                        |
| US-014 | see related verification/receipt/security mail for a saved site          | same mailbox and sender/link-site association                    | AC-LIB-002                                                        |
| US-015 | keep several identities and retrieve domain-grouped accounts             | vault state and inbox liveness constrain replay                  | AC-PROFILE-001–002; AC-LOGIN-001–002                              |
| US-016 | back up selected data and restore on another device                      | encryption password/source key wrapping needed for portability   | AC-BK-001–008                                                     |
| US-017 | upload encrypted scheduled snapshots to my WebDAV server                 | permission/network/config/vault allow it                         | AC-BK-009–010                                                     |
| US-018 | optionally use my AI endpoint and retain local fallback                  | explicit config and AI mode                                      | AC-DETECT-001–003                                                 |
| US-019 | inspect activity and configure dashboard                                 | detailed history bounded100, summaries90days                     | AC-ACT-001–004                                                    |
| US-020 | use keyboard selection/menu/reorder without mouse                        | focus in owning list or dialog; native browser limits            | AC-KEY-001–002; AC-A11Y-001–007                                   |
| US-021 | copy secrets with a configured clear deadline and honest status          | Clipboard API read/write may be denied                           | AC-CLIP-001–003                                                   |
| US-022 | explicitly allow an agent to use active inbox tools                      | site opt-in, extension-owned gesture for create/burn             | API tool contracts and AC-SEC cases                               |

Source references and detailed steps are supplied in the owning product/interface documents; an acceptance ID range is a reference to that document's individual cases, not proof those tests ran during documentation generation.
