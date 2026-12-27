# Change notes

Per-release notes describing what changed and why, written by the agent that made
the change. Git history says what landed; these files say what it means for
behavior, verification and known limits — context a commit subject cannot hold.

## Layout

```
docs/changes/<release>/<agent>.md
```

- `<release>` is the version the change ships in, matching the version string the
  commit is named for (`v3.0.0-beta-106`). Create the directory when it does not
  exist and reuse it for every change in that release.
- `<agent>` is the harness that made the change, lowercase and hyphenated:
  `freebuff.md`, `codex.md`, `claude.md`. One file per agent per release — append
  a section instead of rewriting the file, and never edit another agent's file.
  Separate files are what keep parallel agents from conflicting on one document.

## What an entry says

- The behavior that changed, in user terms, and why it changed.
- How it was verified: the checks actually run and their result. Say what was
  **not** verified rather than implying coverage.
- Known limits or follow-ups that were deliberately left out of scope.
- Measurements, when performance is part of the change: the before and after
  numbers, and the inputs they came from.

What it does not say: a restatement of the commit log, a list of touched files, or
a copy of the diff. Write the change under the release it actually ships in, and
do not retro-edit an older entry when the code moves on.

This directory is repository documentation, not the public site:
`bun run docs:build` reads only `docs-site/content`, so nothing here is published.
