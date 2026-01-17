Status: DONE

# T1: fix the review doc in state/filesystem-review.md

## Prompt

"create dev tasks with reasonable granularity to fix state\\filesystem-review.md"

## Objectives / scope

- Bring the review document into compliance with repo markdown rules (no :lineNumber links, relative paths, sentence-case headers).
- Ensure the review accurately reflects the current filesystem server behavior and code locations.
- Add/repair state index entry points (create state/main.md if missing) and link the review + tasks.

Out of scope:

- Implementing code changes in src/filesystem (covered by other tasks).

## Checklist

- [x] Remove ":lineNumber" usage from markdown links in ../filesystem-review.md (use plain links or code spans).
- [x] Verify referenced files/functions still exist and update references as needed (../../src/filesystem/*).
- [x] Add a short "Current status" section clarifying which proposals are already implemented in local head vs origin/main.
- [x] Create ../main.md (state index) if absent; link to ../filesystem-review.md and this task set.

## Notes / decisions

- Repo rule: do not use :lineNumber notation inside markdown links.
- Keep this doc descriptive; implementation work goes into separate T* tasks.

## Action log

- 2026-01-16: Task created.
- 2026-01-16: Updated state/filesystem-review.md links (no :lineNumber), added "Current status", and created state/main.md index.
