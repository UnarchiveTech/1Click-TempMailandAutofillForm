# Branch protection policy and verification

Status: **IMPLEMENTED tooling from complete source review**. Complete scripts/check-branch-protection.ts (474 lines), enforce-branch-protection.ts (1,041 lines) and their complete unit files (17 + 32 = 49 bodies) inspected. No GitHub API request, token lookup, credential command, policy mutation, dry run, subprocess test or application test executed. This documents the repository's tools, not the current live GitHub protection state. [Deployment](Deployment-Specification.md) owns release workflow behavior; [Audit runner](Audit-Version-and-Type-Coverage.md) owns checker membership.

## BRANCHHELP-001 — Inputs, repository and credential resolution

Default required context is the exact string `PR Validation / validate`. It refers to the PR workflow rather than push-only Main Push Validation, because a required check needs a result on the proposed head. This rationale is an implementation policy, not evidence that a remote status currently reports under that name. Default branch main; default ruleset name Main validation gate; default required workflow .github/workflows/pr-validation.yml.

Both tools parse --name=value or separate values, recognize help and reject unknown arguments with exit1. A missing/empty option value is generally ignored rather than rejected; the following option token can be consumed as a value. Boolean flags with =suffix still apply the boolean action, not parse true/false. No automatic repository branch discovery replaces the default main.

Repository: explicit --repo, otherwise trimmed GITHUB_REPOSITORY, otherwise git config remote.origin.url parsed. Helpers do not read process state when called with explicit synthetic arguments. Remote parser trims, removes terminal .git, accepts scp-like and http/https/ssh/git URL shapes on any host, splits/filter-empty path segments and requires exactly owner/repo. It is not restricted to GitHub host nor a general URL parser; trailing query/fragment/port/path validation is not comprehensive. detectRepo doesn't validate an environment string; main later requires two nonempty slash components, without a full owner/repository identifier grammar. Branch path is encodeURIComponent; owner/name interpolated as supplied.

Token: explicit --token, then pickToken's GH_TOKEN ?? GITHUB_TOKEN, trim or null, then gh auth token. **A present empty/whitespace GH_TOKEN prevents falling back to GITHUB_TOKEN inside pickToken**; subsequent CLI gh fallback may still run. Explicit token is not additionally trimmed. Git/gh lookup catches errors and returns null; commands use inherited process context. No token values are logged by the source's normal request-summary paths or reproduced here.

API base GITHUB_API_URL or https://api.github.com, one trailing slash removed. Headers Accept application/vnd.github+json, Bearer token, API version2022-11-28, Content-Type application/json. Standard fetch with no explicit timeout/retry/abort/pagination framework; response JSON parsed unless204, parse failure leaves undefined. API base is configurable; code does not constrain it to the remote's host. Source inspection establishes request construction only, not external API acceptance.

## BRANCHHELP-002 — Read-only gate and its actual skip matrix

Checker CLI additionally accepts repeated --context and --workflow. Required contexts are default plus extras, deduped preserving order; workflow paths remain supplied list. Help returns before remote/token lookup. Missing repository or token warns and returns0. Invalid configured repo exits1.

GET /repos/{owner}/{repo}/rules/branches/{encodedBranch}:200 accepts array, otherwise empty;404 treated empty; any other status **warns and returns0 immediately**, without trying classic protection. Network exception likewise skip0. Thus its header's narrow no-token/403 skip explanation does not enumerate all actual skips. Then GET /repos/.../branches/{branch}/protection: capture any returned status, body only200; network error leaves null. No actual GitHub API calls were made here.

Extractors accept only string context fields inside type required_status_checks parameters.required_status_checks arrays; workflows extracts only string path fields inside type workflows parameters.workflows. Dedupe in encounter order. No validation of integration/app ID, workflow repository/ref, strictness, bypass, rule conditions, enforcement object or workflow contents. The rules endpoint is trusted to return applicable active rules; pure helpers themselves do not filter an enforcement field. Classic extractor reads required_status_checks.contexts only, returns null when absent/nonobject, [] for enabled shape without string array. Does not additionally consume an integration-bound checks array.

evaluateGate normalizes nonarray rules to []. A rule with matching type counts hasRulesGate even malformed/empty parameters. Classic readable iff status200. If readable or hasRulesGate, union contexts from both sources and require every configured context; workflows must all occur in rules paths. They can be distributed across mechanisms: **no single mechanism must cover every context** despite the introduction's wording. Empty required lists can make malformed but qualifying shapes pass in the pure helper; CLI always adds default context.

| Rules / classic state                                              | Verdict                                    |
| ------------------------------------------------------------------ | ------------------------------------------ |
| Classic200 or any status/workflow rule; all configured names found | pass true, skip false                      |
| Same, missing any context/workflow                                 | pass false, skip false; list missing names |
| No rules and classic404                                            | failure; no protection, remediation hint   |
| No rules and classic403                                            | skip true, pass false; access warning      |
| No rules and classic other/null                                    | skip true, pass false; unverifiable status |
| Nonempty rules with no matching gate, classic not200               | failure, even if classic403                |

CLI verified result returns0; skipped returns0 with warning; definite failure prints found contexts/workflows and exits1. A green audit can therefore mean skipped/unverifiable, not protected. Verify checks only context/workflow presence; it cannot certify admin enforcement, no force pushes/deletions, review count, strict branches, bypass privileges, workflow trigger validity or actual successful checks. Import is guarded; main Promise has no outer general catch.

17 unit bodies: rule contexts2, workflow paths1, classic contexts3, verdict11. Cover rules/classic pass, workflow with/without status, missing context, disabled classic checks, missing workflow, both absent,403skip, unrelated rules fail,500skip. No CLI fetch failures/status skips, empty required list, distributed context union, wrong workflow repository/ref, malformed body, actual remote enforcement or authentication test. Some pass/fail fixtures assert only selected flags/messages, not every field.

## BRANCHHELP-003 — Classic policy merge and mutation sequence

buildProtectionBody accepts unknown current object, normalizes a **subset** of fields. Contexts: existing string contexts + default + extra, deduped; strict = requested OR existing true. Does not preserve integration-bound checks objects or unknown required-status parameters. enforce_admins is exactly option (defaulttrue), so --no-enforce-admins can relax an existing true policy; not universally false→true as comment claims.

Existing reviews, when objectlike, reconstruct numeric required_approving_review_count (any number, no finite/range clamp; fallback1) and strict-true dismiss_stale_reviews/require_code_owner_reviews/require_last_push_approval. Existing zero review count remains zero even --require-pr; flag adds a one-approval object only when no existing review object. Other review policy fields aren't retained. Existing restrictions reconstruct users.login, teams.slug, apps.slug string arrays; unrecognized entries dropped. required_linear_history, allow_force_pushes, allow_deletions, required_conversation_resolution and required_signatures read only object.enabled===true. Existing allowed force/deletion true remain true. Other branch policy fields omitted. Therefore “non-destructive merge” means preservation of these named fields, not every GitHub setting.

Classic CLI requires repo/token even --dry-run. Removal branch runs **before dry-run handling**: --remove requires --yes then DELETE protection;200/204success, other failure. Consequently --remove --yes --dry-run still deletes by source control flow. This is documented as current behavior, not executed here or a recommended invocation.

Ordinary flow GET protection;404null,200body, other status fails. Build request body above. --dry-run prints planned JSON and returns without PUT after read. Otherwise PUT, require200; failure includes API message when string, then exits1. Success prints planned policy, no follow-up GET/verification; no transaction against a concurrent administrator's changes or rollback. Request includes required_signatures field; no separate signature endpoint operation in this tool, so API acceptance/enforcement of that request shape is **UNVERIFIED**. Network/JSON/write failures aren't all converted to fail messages by an outer catch.

## BRANCHHELP-004 — Ruleset replacement and bypass parsing

Ruleset modes enforce levels disabled/active/evaluate (CLI exact enum); --ruleset-name, repeated --exclude-branch, --required-workflow or --no-required-workflow, --workflow-ref, positive integer --workflow-repository-id and repeated --bypass-actor. Strict/review/extra check flags also apply. --no-enforce-admins has no separate ruleset builder field; bypass actors govern exceptions there. No CLI option explicitly clears existing bypass list to empty; pure options can pass [] (truthy) to do so.

parseBypassActor splits Type:id:mode, uses first three segments and ignores extras. Type case-insensitive among Integration, OrganizationAdmin, RepositoryRole, Team, DeployKey, User; modes exact always(default)/pull_request/exempt. Number(rawId) must integer>0, not necessarily decimal/safe integer; blank absent meansnull. OrganizationAdmin/DeployKey reject any numeric ID; other types require it. DeployKey+pull_request rejected. No whitespace normalization, remote actor-existence or permissions check. Comment says OrganizationAdmin ignores ID, but code rejects it.

buildRulesetBody **replaces** rule list and branch conditions, does not merge existing rules/contexts/reviews/exclusions. Ordered rules:

1. required_status_checks default + supplied contexts, each {context}, strict exactly requested (can relax existing strict).
2. Optional workflows with path, numeric repository_id, optional truthyref. Guard only repositoryId<=0; pure caller NaN/noninteger can escape it, whereas CLI explicit ID validation is stricter. No trigger/path existence fetch.
3. Optional pull_request, one approval, dismiss stale/codeowner/lastpush/thread resolution false; existing stricter review settings not retained.
4. non_fast_forward and deletion, always.

name option ?? existing string ?? default; enforcement option ?? existing string ?? active. Pure builder doesn't enum-validate existing/caller strings. targetbranch; include [refs/heads/<branch>], exclude copied options only. Null bypass option preserves existing nonempty list, normalizing entries with actor_type string, numeric ID or null, mode string or always; no parseBypassActor validation of preserved entries. Explicit list replaces it, including pure [] emits bypass_actors:[]; absent/empty existing list omits field. Preservation can carry evaluate/disabled enforcement, so successful API write isn't evidence active protection.

Ruleset removal requiresyes; find by name then DELETE200/204success, otherwisefail; also precedes dry-run guard. Ordinary flow resolves current repository's numeric ID via GET repository if workflow requested and no explicitID, requiring200+number (not finite/positive at that seam). findRuleset GET ?per_page=100&includes_parents=false, first same-name Repository or missing source_type; **no pagination or status check**. API nonarray/error becomes no match, potentially leading to POST rather than safe refusal. getRuleset returns null unless200, so unreadable existing policy can be rebuilt from defaults and overwritten by PUT rather than preserve fields. No latest-state revision guard.

--dry-run still performs those GETs, then prints body; otherwise existing→PUT/id, absent→POST,200/201success. No post-write read or checker invocation. Ruleset plan/account support/required workflow triggers not locally validated; server may reject. Error statuses on writes fail, but list/get degradation differs header's “any API failure exits1.” Neither policy tool executed in this task.

## BRANCHHELP-005 — Existing assertion map and acceptance

32 enforcer tests: remote3, detectRepo3, pickToken3, classic10, bypass4, ruleset9. Classic fixtures assert default fields, exact default context, merge/dedupe/strict, added PR, selected existing review/restriction/boolean/admin settings, JSON roundtrip. They do not establish preservation of unknown policy fields/integration binding/signature API behavior, or fresh context result on PR heads. Ruleset fixtures assert default ordered body, omitted workflow, repoID0throws, strict+PR+extra, ref, name/enforcement/bypass preservation, explicit override, branch excludes, JSON roundtrip. Workflow-ref test uses conditional assertion without independently requiring workflows exists in that body (default body test covers presence separately). No CLI or network tests; malformed lookup status/pagination/dry-run removal/partial remote races are source-derived limits, not executed failures.

| Test ID           | Requirement    | Preconditions/steps                                            | Expected result/edge                                                                                           |
| ----------------- | -------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| AC-BRANCHHELP-001 | BRANCHHELP-001 | Resolve explicit/env/remote repository                         | Exact precedence; any accepted remote host, two path components required later                                 |
| AC-BRANCHHELP-002 | BRANCHHELP-001 | GH token empty but GitHub token present                        | pickToken returnsnull; CLI may try gh, doesn't choose second env value                                         |
| AC-BRANCHHELP-003 | BRANCHHELP-001 | Parse options/help/missing value                               | Defaults and finite enums; no implicit current branch or general missing-value validation                      |
| AC-BRANCHHELP-004 | BRANCHHELP-002 | Contexts split across classic/rules and required workflow path | Union can satisfy; path comparison ignores repository/ref                                                      |
| AC-BRANCHHELP-005 | BRANCHHELP-002 | No rules with404/403/500/null protection                       | 404fails; other listed unverifiable states skip0 in CLI                                                        |
| AC-BRANCHHELP-006 | BRANCHHELP-002 | Rules request network/error status                             | Warn/return0 before classic; green not verified protection                                                     |
| AC-BRANCHHELP-007 | BRANCHHELP-002 | Existing unrelated rules but unreadable classic                | Definite helper failure rather than403skip                                                                     |
| AC-BRANCHHELP-008 | BRANCHHELP-003 | Build classic from selected existing settings                  | Named subset reconstructed, defaults/checks merged, unknown fields not guaranteed                              |
| AC-BRANCHHELP-009 | BRANCHHELP-003 | Existing0approval/admintrue/forceallowed with options          | Existingreview0kept, adminoptioncanrelax, existingallowedforce retained                                        |
| AC-BRANCHHELP-010 | BRANCHHELP-003 | Ordinary dry-run versus remove+yes+dry-run                     | Ordinary reads/prints only; removal branch would still DELETE; never invoke against live repo during docs task |
| AC-BRANCHHELP-011 | BRANCHHELP-003 | PUT status versus subsequent verification                      | 200accepted summary only, no readback/atomic update guarantee                                                  |
| AC-BRANCHHELP-012 | BRANCHHELP-004 | Parse bypass type/ID/mode/extra segments                       | Finite case rules/Number integer; extra segments ignored, no actor lookup                                      |
| AC-BRANCHHELP-013 | BRANCHHELP-004 | Ruleset current stricter contexts/reviews/conditions           | Rules/conditions replaced from options, selected metadata/bypasses preserved                                   |
| AC-BRANCHHELP-014 | BRANCHHELP-004 | Existing disabled/evaluate enforcement or malformed actors     | Strings/normalized selected actors preserved without semantic activation proof                                 |
| AC-BRANCHHELP-015 | BRANCHHELP-004 | Required workflow and missing/invalid repository ID            | CLI lookup/default/request validation distinctions; pure <=0check narrower                                     |
| AC-BRANCHHELP-016 | BRANCHHELP-004 | List/get error or >100rulesets                                 | No pagination/status check on list, failed detailnull; duplicate/default replacement risk explicit             |
| AC-BRANCHHELP-017 | BRANCHHELP-004 | Ruleset dry-run removal                                        | Same removal-before-dryrun behavior; source contract only                                                      |
| AC-BRANCHHELP-018 | BRANCHHELP-004 | POST/PUT200/201 versus actual active gate                      | API status accepted, no readback; disabled/evaluate or unsupported plan separate                               |
| AC-BRANCHHELP-019 | BRANCHHELP-005 | Reconcile checker17/enforcer32tests                            | 49pure fixture bodies, finite field/conditional assertion limits                                               |
| AC-BRANCHHELP-020 | BRANCHHELP-005 | Report verification evidence                                   | No credentials/network/policy operations performed; live protection UNVERIFIED                                 |

Evidence: complete two scripts and tests/unit/scripts/{check-branch-protection,enforce-branch-protection}.test.ts. Endpoint/option/payload facts above are from code, not newly checked GitHub documentation or live API state; no general current-platform guarantee is asserted.
