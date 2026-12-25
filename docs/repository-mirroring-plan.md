# Repository mirroring for 1Click

**Status** · Workflows and local verification in place. Hosted rollout pending.

## Scope

Mirror the Git history, `main`, and tags for Temp Mail & Autofill Form by 1Click across GitHub, GitLab, and Codeberg. GitHub remains the home for pull request checks, release publishing, and docs and demo deployment. Issues, reviews, release attachments, CI artifacts, and deployment settings stay on their respective platforms.

The [README](../README.md) identifies `github.com/UnarchiveTech/1Click-TempMailandAutofillForm.git` as the upstream project. The local checkout is on `main`. GitHub validation also accepts `master`. Add `master` to the sync allowlist only if a maintainer confirms it is still an active branch. Confirm the GitLab and Codeberg namespaces and repository visibility before provisioning the mirrors.

## Workflow files and settings

| Direction                    | Workflow                                                        | Repository settings                                                                                             |
| ---------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| GitHub → GitLab and Codeberg | [.github/workflows/mirror.yml](../.github/workflows/mirror.yml) | Secrets `GITLAB_TOKEN` and `CODEBERG_TOKEN`. Variables `GITLAB_REPO`, `CODEBERG_REPO`, and `CODEBERG_USERNAME`. |
| GitLab → GitHub              | [.gitlab-ci.yml](../.gitlab-ci.yml)                             | Secret `GITHUB_TOKEN`, masked and protected. Variables `GITHUB_REPO` and `MIRROR_RETURN_MODE`.                  |
| Codeberg → GitHub            | [.forgejo/workflows/sync.yml](../.forgejo/workflows/sync.yml)   | Secret `GH_SYNC_TOKEN`. Variables `GH_SYNC_REPO`, `GH_SYNC_MODE`, and optional `GH_SYNC_RUNNER`.                |

- Protect `main` and the tag refs you want to mirror on GitHub. The workflow checks `github.ref_protected` before using either destination secret. It handles `main` and tag pushes in separate jobs for each mirror. Run **Mirror GitHub repository** manually from `main` to seed or reconcile both destinations. A failure on one mirror leaves the other job free to finish.
- GitLab accepts branch and tag push pipelines on the allowlist. Confirm that `main` and allowed tag patterns are protected so those pipelines receive `GITHUB_TOKEN`. Missing credentials produce a clear disabled result. [GitLab CI/CD variables](https://docs.gitlab.com/ci/variables/)
- Protect `main` and restrict creation of tags to trusted maintainers on Codeberg before storing `GH_SYNC_TOKEN`. Enable repository Actions after the Forgejo-specific workflow is present on `main`. Forgejo falls back to `.github/workflows` when `.forgejo/workflows` is absent. The default runner label is `docker`. Set `GH_SYNC_RUNNER` if your runner uses a different label and supports the `node:24-bookworm` job container. Use `GH_SYNC_REPO` because `GITHUB_` is reserved for Forgejo Actions variables. [Codeberg runners](https://docs.codeberg.org/ci/actions/) · [Forgejo workflow discovery](https://forgejo.org/docs/latest/user/actions/overview/) · [Forgejo variables](https://forgejo.org/docs/latest/user/actions/basic-concepts/)

Both return modes default to `off`. Set `MIRROR_RETURN_MODE` on GitLab or `GH_SYNC_MODE` on Codeberg to `review` to stage branch changes for a GitHub PR. Set the mode to `direct` only when the GitHub identity can meet the branch requirements on a push. In either enabled mode, ordinary tags may sync and release tags go to maintainer review.

Example values, pending confirmation of the mirror namespaces:

```text
GITLAB_REPO=gitlab.com/<gitlab-namespace>/1Click-TempMailandAutofillForm.git
CODEBERG_REPO=codeberg.org/<codeberg-namespace>/1Click-TempMailandAutofillForm.git
CODEBERG_USERNAME=<codeberg-account-that-issued-the-token>
GITHUB_REPO=github.com/UnarchiveTech/1Click-TempMailandAutofillForm.git
GH_SYNC_REPO=github.com/UnarchiveTech/1Click-TempMailandAutofillForm.git
```

Use a distinct service identity for each direction, restricted to its destination repository. Give `GITLAB_TOKEN` Git-over-HTTPS `write_repository` access. Give `CODEBERG_TOKEN` repository write access and set `CODEBERG_USERNAME` to its account. Configure separate repository-scoped GitHub PATs with Contents write for the return legs so their pushes can trigger GitHub Actions. Add Workflows write only if the approved import policy includes changes to `.github/workflows`. Reserve creation of `v*` tags in a GitHub ruleset for release maintainers and keep the return identities outside that bypass list. The runner passes credentials through an ephemeral helper scoped to the exact HTTPS repository. Keep CI debug tracing off for these jobs. [GitLab token scopes](https://docs.gitlab.com/security/tokens/access_token_scopes/) · [Codeberg HTTPS authentication](https://docs.codeberg.org/security/2fa/) · [GitHub workflow triggers](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)

## Sync rules

The three workflows share the [Git sync runner](../scripts/mirror-repository.mjs). It requires Node and Git, with no package installation.

1. Validate the destination and the exact `refs/heads/main` or `refs/tags/...` ref. Ignore delete events. Read the current source ref before pushing so delayed jobs cannot publish superseded branch tips or recreate deleted refs.
2. Use `git ls-remote --refs --exit-code` to check the exact target ref. An absent ref can be created. Auth and transport errors fail the job. Matching object IDs exit successfully with no write. Compare the tag object ID itself to preserve annotated tags and signatures. [Git ls-remote](https://git-scm.com/docs/git-ls-remote)
3. Push the single explicit refspec with an ordinary `git push`. On a competing push, re-read the destination. If it has converged to the same object or already contains the source branch commit, finish with no write. Diverged branch histories and same-name tags with different objects fail with the source and destination IDs. Resolve conflicts through the normal review process. [Git push rules](https://git-scm.com/docs/git-push)
4. Reconcile missed refs through the manual GitHub job. For a tag inventory, compare and push tags individually. GitHub can omit tag push events when more than three tags are sent together, and a blanket `--tags` can introduce unrelated tags. [GitHub push events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#push)

Every sync converges on a ref and its object ID. A GitHub push may trigger both mirror-side jobs, but their comparison sees the same ref on GitHub and exits. A successful return push to GitHub triggers the fan-out to the other mirror. The runner never force-pushes, moves tags, deletes refs, or mirrors pull request refs.

## Review and release controls

- Keep GitHub branch requirements in force. In `review` mode, the runner publishes incoming `main` commits to `mirror-import/gitlab/main` or `mirror-import/codeberg/main`. Open or update the GitHub PR from that branch. Preserve source ancestry with a merge commit where allowed so the next mirror push remains a fast-forward. If linear history is required, keep mirror `main` as a replica and take contributions on separate branches for manual PR import. [GitHub branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) · [GitHub rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
- GitHub-originated tags propagate to both mirrors. Ordinary tags can return from either mirror. Reserve creation of `v*` tags on GitHub for release maintainers. If a mirror creates one, report it for maintainer review and verify its tag object and target before publishing it. A `v*` push currently creates or updates a GitHub Release, and store submissions run through manual dispatch. Keep that boundary in force during bootstrap and recovery. [Release workflow](../.github/workflows/release.yml)
- Test live synchronization with an ordinary throwaway tag in a disposable repository. A reverse `main` update on production also enters the existing validation, docs, and demo triggers. [Main validation](../.github/workflows/main-push-validation.yml) · [Docs deploy](../.github/workflows/docs-deploy.yml) · [Demo workflow](../.github/workflows/web-demo.yml)

## Rollout and acceptance

1. Confirm repo URLs, visibility, active branches, who can push protected refs, and runner access. Provision empty destination repositories where possible. For an existing repository, compare its history and tag objects first and reconcile differences before enabling any write job.
2. Add and test the runner and workflow definitions. Keep return jobs disabled initially. Seed the mirrors from GitHub and reconcile existing tags. Confirm the correct Forgejo workflow is present before enabling Codeberg Actions.
3. In disposable repositories, verify branch and annotated tag round trips, equal-ref skips, duplicate and stale events, destination outages, auth failure, divergent branches, and conflicting tags. Confirm release-tag attempts from mirrors go to review, protected branch imports take the intended path, and logs contain no credentials.
4. Enable one return direction at a time. After each one, confirm GitHub receives the approved test change, the other mirror receives it, and the return jobs converge without additional pushes. Check workflow syntax and use local bare Git repositories for the runner's repeatable verification.
5. For recovery, disable the affected direction, compare remote refs, and resolve any divergence before running reconciliation. Rotate or revoke only the affected service credential if it needs replacement.

Run `bun test --isolate tests/unit/scripts/mirror-repository.test.ts` to exercise the runner against temporary local bare repositories. Hosted verification requires the repository settings and credentials above.
