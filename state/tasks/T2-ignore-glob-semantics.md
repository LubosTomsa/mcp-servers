Status: NEW

# T2: define and implement ignore glob semantics (basename patterns)

## Prompt

"create dev tasks with reasonable granularity to fix state\\filesystem-review.md"

## Objectives / scope

- Define unambiguous ignore semantics for patterns passed via --ignore.
- Fix the policy bypass where bare-name patterns like .svn do not match nested entries.
- Keep behavior consistent across platforms (Windows path normalization/case behavior).

In scope files:

- ../../src/filesystem/lib.ts
- ../../src/filesystem/path-utils.ts (if useful)

## Checklist

- [ ] Specify semantics in code comments:
  - [ ] Patterns with a path separator match root-relative paths.
  - [ ] Patterns without a separator are treated as basenames (equivalent to **/<name> and **/<name>/**).
- [ ] Update ignore matching implementation to support basename patterns correctly.
- [ ] Ensure matching happens against normalized root-relative paths (forward slashes) with dotfiles enabled.
- [ ] Confirm behavior for both files and directories (directory-style matches should block descendants).

## Notes / decisions

- This task should not change allowlist behavior; ignore is an additional restriction.
- Coordinate with T3/T6 so detection and compilation align with semantics.

## Action log

- 2026-01-16: Task created.
