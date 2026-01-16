Status: NEW

# T7: harden list operations to avoid leaking denied entries

## Prompt

"create dev tasks with reasonable granularity to fix state\\filesystem-review.md"

## Objectives / scope

- Ensure listing-style tools do not reveal entries that would fail validatePath(), including symlinks that point outside allowed roots.
- Make behavior consistent across list_directory, list_directory_with_sizes, and directory_tree.

In scope files:

- ../../src/filesystem/index.ts
- ../../src/filesystem/lib.ts

## Checklist

- [ ] Identify all listing implementations and confirm where filtering is applied.
- [ ] For each listing tool, validate each entry before returning it to the client.
- [ ] Add tests that create an in-root symlink pointing outside the root (skip or adapt on Windows if symlink creation is restricted).
- [ ] Update the review doc to mark this as addressed (T1 follow-up).

## Notes / decisions

- If symlink tests are flaky on Windows CI, use conditional skip with a clear explanation.

## Action log

- 2026-01-16: Task created.
